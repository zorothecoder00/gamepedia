// ============================================================
// GAMEPEDIA TG — Avancement automatique du vainqueur
//
// Match suivant : le lien Match.nextMatchId s'il existe (import
// Challonge). À défaut, il est déduit de la position, uniquement en
// élimination directe régulière (chaque round a deux fois moins de
// matchs que le précédent). Dans les autres cas (exemptions, double
// élimination sans lien), on n'avance personne plutôt que de deviner.
// ============================================================

import type { Prisma } from "@prisma/client";

export class AdvanceError extends Error {}

export interface Destination {
  matchId: string;
  slot: number;
}

interface PositionedMatch {
  id: string;
  round: number | null;
  matchNumber: number | null;
}

/** Match suivant d'après la position dans un tableau régulier, sinon null. */
export function nextByPosition(matches: PositionedMatch[], matchId: string): Destination | null {
  const current = matches.find((m) => m.id === matchId);
  if (!current?.round || current.round < 0) return null;
  const inRound = (round: number) => matches.filter((m) => m.round === round);
  const from = inRound(current.round);
  const to = inRound(current.round + 1);
  if (to.length === 0 || from.length !== to.length * 2) return null;
  if ([...from, ...to].some((m) => m.matchNumber == null)) return null;

  const byNumber = (a: PositionedMatch, b: PositionedMatch) => a.matchNumber! - b.matchNumber!;
  const index = from.sort(byNumber).findIndex((m) => m.id === matchId);
  return { matchId: to.sort(byNumber)[Math.floor(index / 2)].id, slot: (index % 2) + 1 };
}

interface Entrant {
  id: string;
  teamId: string | null;
  playerId: string | null;
}

interface AdvancingMatch {
  id: string;
  stageId: string;
  nextMatchId: string | null;
  nextMatchSlot: number | null;
  stage: { format: string };
  participants: Entrant[];
}

const sameEntrant = (a: Entrant, b: Entrant) =>
  a.teamId ? a.teamId === b.teamId : !!a.playerId && a.playerId === b.playerId;

/**
 * Place le vainqueur dans le match suivant. Si le résultat est corrigé,
 * l'ancien qualifié est remplacé ; sans vainqueur (nul, réinitialisation),
 * il est retiré. Lève AdvanceError si le match suivant a déjà commencé.
 * Renvoie le match rejoint, ou null si personne n'avance.
 */
export async function advanceWinner(
  tx: Prisma.TransactionClient,
  match: AdvancingMatch,
  winnerId: string | null,
): Promise<{ matchNumber: number | null } | null> {
  let dest: Destination | null = null;
  if (match.nextMatchId && match.nextMatchSlot) {
    dest = { matchId: match.nextMatchId, slot: match.nextMatchSlot };
  } else if (match.stage.format === "SINGLE_ELIMINATION") {
    const siblings = await tx.match.findMany({
      where: { stageId: match.stageId },
      select: { id: true, round: true, matchNumber: true },
    });
    dest = nextByPosition(siblings, match.id);
  }
  if (!dest) return null;

  const next = await tx.match.findUnique({
    where: { id: dest.matchId },
    select: { matchNumber: true, status: true, participants: true },
  });
  if (!next) return null;

  const winner = match.participants.find((p) => p.id === winnerId) ?? null;
  // Ancien(s) qualifié(s) issus de ce match, qui ne sont plus vainqueurs
  const outdated = next.participants.filter(
    (n) => match.participants.some((p) => sameEntrant(p, n)) && !(winner && sameEntrant(winner, n)),
  );
  const present = !!winner && next.participants.some((n) => sameEntrant(winner, n));
  const reached = winner ? { matchNumber: next.matchNumber } : null;
  if (outdated.length === 0 && (present || !winner)) return reached;

  const label = next.matchNumber ? `Le match suivant (#${next.matchNumber})` : "Le match suivant";
  if (next.status !== "SCHEDULED" && next.status !== "CANCELLED") {
    throw new AdvanceError(`${label} a déjà commencé : réinitialisez-le avant de modifier ce résultat.`);
  }

  if (outdated.length > 0) {
    await tx.matchParticipant.deleteMany({ where: { id: { in: outdated.map((o) => o.id) } } });
  }
  if (winner && !present) {
    const others = next.participants.filter((n) => !outdated.includes(n));
    if (others.length >= 2 || others.some((o) => o.slot === dest.slot)) {
      throw new AdvanceError(`${label} a déjà un autre participant à la place du vainqueur.`);
    }
    await tx.matchParticipant.create({
      data: { matchId: dest.matchId, teamId: winner.teamId, playerId: winner.playerId, slot: dest.slot },
    });
  }
  return reached;
}
