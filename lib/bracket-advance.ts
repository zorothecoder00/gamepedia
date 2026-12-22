// ============================================================
// GAMEPEDIA TG — Avancement automatique du vainqueur et du perdant
//
// Match suivant : le lien Match.nextMatchId s'il existe (import
// Challonge). À défaut, il est déduit de la position, uniquement en
// élimination directe régulière (chaque round a deux fois moins de
// matchs que le précédent). Dans les autres cas (exemptions, double
// élimination sans lien), on n'avance personne plutôt que de deviner.
//
// Le perdant ne descend (tableau loser, 3e place) que si le lien
// Match.loserNextMatchId existe : Challonge croise les places, elles
// ne se déduisent pas de la position.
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
  loserNextMatchId: string | null;
  loserNextMatchSlot: number | null;
  stage: { format: string };
  participants: Entrant[];
}

const sameEntrant = (a: Entrant, b: Entrant) =>
  a.teamId ? a.teamId === b.teamId : !!a.playerId && a.playerId === b.playerId;

type Reached = { matchNumber: number | null } | null;

/**
 * Place le vainqueur et le perdant dans leurs matchs suivants. Si le
 * résultat est corrigé, les joueurs déjà placés sont remplacés ; sans
 * vainqueur (nul, réinitialisation), ils sont retirés. Lève AdvanceError
 * si un match à modifier a déjà commencé.
 */
export async function advancePlayers(
  tx: Prisma.TransactionClient,
  match: AdvancingMatch,
  winnerId: string | null,
): Promise<{ winnerTo: Reached; loserTo: Reached }> {
  const winner = match.participants.find((p) => p.id === winnerId) ?? null;
  const others = match.participants.filter((p) => p !== winner);
  const loser = winner && others.length === 1 ? others[0] : null;

  let winnerDest: Destination | null = null;
  if (match.nextMatchId && match.nextMatchSlot) {
    winnerDest = { matchId: match.nextMatchId, slot: match.nextMatchSlot };
  } else if (match.stage.format === "SINGLE_ELIMINATION") {
    const siblings = await tx.match.findMany({
      where: { stageId: match.stageId },
      select: { id: true, round: true, matchNumber: true },
    });
    winnerDest = nextByPosition(siblings, match.id);
  }
  const loserDest =
    match.loserNextMatchId && match.loserNextMatchSlot
      ? { matchId: match.loserNextMatchId, slot: match.loserNextMatchSlot }
      : null;

  return {
    winnerTo: winnerDest && (await place(tx, match, winnerDest, winner)),
    loserTo: loserDest && (await place(tx, match, loserDest, loser)),
  };
}

/** Met `entrant` (ou personne) à la place `dest`, réservée aux joueurs de `match`. */
async function place(
  tx: Prisma.TransactionClient,
  match: AdvancingMatch,
  dest: Destination,
  entrant: Entrant | null,
): Promise<Reached> {
  const next = await tx.match.findUnique({
    where: { id: dest.matchId },
    select: { matchNumber: true, status: true, participants: true },
  });
  if (!next) return null;

  // Joueur de ce match placé là par un résultat précédent. On ne regarde que
  // cette place : l'autre peut accueillir le même joueur revenu par le
  // tableau loser (perdant de la finale winner en grande finale).
  const outdated = next.participants.filter(
    (n) =>
      (n.slot === null || n.slot === dest.slot) &&
      match.participants.some((p) => sameEntrant(p, n)) &&
      !(entrant && sameEntrant(entrant, n)),
  );
  const present = !!entrant && next.participants.some((n) => sameEntrant(entrant, n));
  const reached = entrant ? { matchNumber: next.matchNumber } : null;
  if (outdated.length === 0 && (present || !entrant)) return reached;

  const label = next.matchNumber ? `Le match suivant (#${next.matchNumber})` : "Le match suivant";
  if (next.status !== "SCHEDULED" && next.status !== "CANCELLED") {
    throw new AdvanceError(`${label} a déjà commencé : réinitialisez-le avant de modifier ce résultat.`);
  }

  if (outdated.length > 0) {
    await tx.matchParticipant.deleteMany({ where: { id: { in: outdated.map((o) => o.id) } } });
  }
  if (entrant && !present) {
    const remaining = next.participants.filter((n) => !outdated.includes(n));
    if (remaining.length >= 2 || remaining.some((r) => r.slot === dest.slot)) {
      throw new AdvanceError(`${label} a déjà un autre participant à cette place.`);
    }
    await tx.matchParticipant.create({
      data: { matchId: dest.matchId, teamId: entrant.teamId, playerId: entrant.playerId, slot: dest.slot },
    });
  }
  return reached;
}
