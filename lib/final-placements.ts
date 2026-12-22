// ============================================================
// GAMEPEDIA TG — Placements finaux déduits du bracket
//
// Une fois toute la phase à élimination jouée : 1er et 2e = finale,
// 3e/4e = match pour la 3e place s'il existe, puis les autres selon le
// tour où ils sont éliminés. Les éliminés d'un même tour sont ex æquo
// (5e, 5e, 5e, 5e puis 9e), comme sur Challonge.
//
// Les joueurs sortis en poules ne sont pas classés (cf. lib/placements).
// Un tournoi sans phase à élimination n'est pas calculé.
// ============================================================

import type { Prisma } from "@prisma/client";

export interface PlacementMatch {
  round: number | null;
  matchNumber: number | null;
  status: string;
  participants: { teamId: string | null; playerId: string | null; isWinner: boolean | null }[];
}
export interface PlacementStage {
  format: string;
  stageNumber: number;
  matches: PlacementMatch[];
}

type Decided = { round: number; number: number; winner: string; loser: string };

const keyOf = (p: { teamId: string | null; playerId: string | null }) => p.teamId ?? p.playerId;

function decide(m: PlacementMatch): Decided | null {
  if (m.status !== "COMPLETED" && m.status !== "FORFEITED") return null;
  if (m.participants.length !== 2 || !m.round) return null;
  const winner = m.participants.find((p) => p.isWinner);
  const loser = m.participants.find((p) => !p.isWinner);
  const w = winner && keyOf(winner);
  const l = loser && keyOf(loser);
  return w && l ? { round: m.round, number: m.matchNumber ?? 0, winner: w, loser: l } : null;
}

/** Place de chaque joueur/équipe (par id), ou null si le bracket n'est pas fini. */
export function bracketPlacements(stages: PlacementStage[]): Map<string, number> | null {
  const played = stages.filter((s) => s.matches.length > 0).sort((a, b) => a.stageNumber - b.stageNumber);
  const isElimination = (s: PlacementStage) => s.format === "SINGLE_ELIMINATION" || s.format === "DOUBLE_ELIMINATION";
  const [main, extra, ...rest] = played.filter(isElimination);
  if (!main || rest.length > 0 || !isElimination(played[played.length - 1])) return null;
  // Seule phase supplémentaire admise : un match isolé pour la 3e place
  if (extra && (extra.matches.length !== 1 || main.format !== "SINGLE_ELIMINATION")) return null;

  const groups =
    main.format === "DOUBLE_ELIMINATION"
      ? doubleElimination(main.matches)
      : singleElimination(main.matches, extra?.matches[0]);
  if (!groups) return null;

  const placements = new Map<string, number>();
  for (const group of groups) {
    const rank = placements.size + 1;
    for (const id of group) {
      if (placements.has(id)) return null; // bracket incohérent
      placements.set(id, rank);
    }
  }
  return placements;
}

/** Perdants regroupés par tour, du dernier tour au premier. */
function losersByRound(matches: Decided[]): string[][] {
  const rounds = new Map<number, string[]>();
  for (const m of matches) {
    const r = Math.abs(m.round);
    rounds.set(r, [...(rounds.get(r) ?? []), m.loser]);
  }
  return [...rounds.entries()].sort((a, b) => b[0] - a[0]).map(([, ids]) => ids);
}

function singleElimination(raw: PlacementMatch[], separateThird?: PlacementMatch): string[][] | null {
  const matches = raw.map(decide);
  const extra = separateThird ? decide(separateThird) : null;
  if (matches.some((m) => !m) || (separateThird && !extra)) return null;
  const all = matches as Decided[];

  // Match pour la 3e place : ses deux joueurs ont déjà perdu dans le tableau
  const isThird = (m: Decided) =>
    [m.winner, m.loser].every((id) => all.some((o) => o !== m && o.loser === id));
  const thirds = extra ? [extra] : all.filter(isThird);
  if (thirds.length > 1) return null;
  const third = thirds[0];
  const tree = all.filter((m) => m !== third);

  const lastRound = Math.max(...tree.map((m) => m.round));
  const finals = tree.filter((m) => m.round === lastRound);
  if (finals.length !== 1) return null;

  const groups = [[finals[0].winner], ...losersByRound(tree)];
  if (!third) return groups;
  const ranked = [third.winner, third.loser];
  if (!ranked.every((id) => groups[2]?.includes(id))) return null;
  return [groups[0], groups[1], [third.winner], [third.loser], ...groups.slice(3)];
}

function doubleElimination(raw: PlacementMatch[]): string[][] | null {
  const lastRound = Math.max(...raw.map((m) => m.round ?? 0));
  const finals = raw
    .filter((m) => m.round === lastRound)
    .sort((a, b) => (a.matchNumber ?? 0) - (b.matchNumber ?? 0));
  const others = raw.filter((m) => m.round !== lastRound).map(decide);
  const first = finals[0] && decide(finals[0]);
  if (!first || finals.length > 2 || others.some((m) => !m)) return null;
  const before = others as Decided[];
  const losers = before.filter((m) => m.round < 0);
  if (losers.length === 0) return null;

  // Revanche : jouée seulement si le vainqueur de la première grande finale
  // vient du tableau loser (il avait déjà une défaite).
  let final = first;
  if (finals[1] && before.some((m) => m.loser === first.winner)) {
    const replay = decide(finals[1]);
    if (!replay) return null;
    final = replay;
  }

  const groups = [[final.winner], [final.loser], ...losersByRound(losers)];
  // Chacun doit avoir perdu en tableau loser ou joué la finale
  const ranked = new Set(groups.flat());
  return before.every((m) => ranked.has(m.winner) && ranked.has(m.loser)) ? groups : null;
}

/** Placements calculés depuis l'état actuel du tournoi en base. */
export async function computePlacements(tx: Prisma.TransactionClient, tournamentId: string) {
  const stages = await tx.tournamentStage.findMany({
    where: { tournamentId },
    select: {
      format: true,
      stageNumber: true,
      matches: {
        select: {
          round: true,
          matchNumber: true,
          status: true,
          participants: { select: { teamId: true, playerId: true, isWinner: true } },
        },
      },
    },
  });
  return bracketPlacements(stages);
}

/**
 * Reporte les placements après un changement de résultat. `before` est le
 * calcul d'avant ce changement : un placement qui en diffère a été saisi à la
 * main (ou importé) et n'est jamais modifié. Renvoie le nombre de mises à jour.
 */
export async function syncPlacements(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  before: Map<string, number> | null,
): Promise<number> {
  const after = await computePlacements(tx, tournamentId);
  if (!before && !after) return 0;

  const participants = await tx.tournamentParticipant.findMany({
    where: { tournamentId },
    select: { id: true, teamId: true, playerId: true, finalPlacement: true },
  });
  const updates = new Map<number | null, string[]>();
  for (const p of participants) {
    const key = keyOf(p);
    if (!key) continue;
    const previous = before?.get(key) ?? null;
    const target = after?.get(key) ?? null;
    if (p.finalPlacement === target) continue;
    if (p.finalPlacement !== null && p.finalPlacement !== previous) continue;
    updates.set(target, [...(updates.get(target) ?? []), p.id]);
  }
  let count = 0;
  for (const [finalPlacement, ids] of updates) {
    await tx.tournamentParticipant.updateMany({
      where: { id: { in: ids } },
      data: { finalPlacement, isEliminated: finalPlacement !== null && finalPlacement !== 1 },
    });
    count += ids.length;
  }
  return count;
}
