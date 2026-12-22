// ============================================================
// GAMEPEDIA TG — Moteur de recalcul des classements
//
// Reconstruit les RankingEntry (cumuls par joueur/équipe) d'une
// saison. Idempotent : on repart de zéro à chaque appel, en
// préservant le rang précédent pour le mouvement.
//
// - Les points viennent des PointAttribution (barème).
// - Les statistiques (tournois joués, victoires, top 3, gains,
//   placements moyens) viennent de TOUTES les participations aux
//   tournois de la saison, y compris celles sans point ni rang
//   Challonge (voir lib/placements.ts pour la convention de tranche).
// ============================================================

import { db } from "./prisma";
import type { Prisma } from "@prisma/client";
import { effectivePlacements } from "./placements";

type Tx = Prisma.TransactionClient;

/** Clé d'agrégation : un joueur OU une équipe. */
function beneficiaryKey(a: { playerId: string | null; teamId: string | null }): string | null {
  if (a.playerId) return `p:${a.playerId}`;
  if (a.teamId) return `t:${a.teamId}`;
  return null;
}

export interface Aggregate {
  playerId: string | null;
  teamId: string | null;
  totalPoints: number;
  totalPrizeMoney: number;
  tournaments: Set<string>;
  wins: number;
  top3Finishes: number;
  placementSum: number;
  relativeSum: number;
  placementCount: number;
}

export function average(sum: number, count: number): number | null {
  return count ? sum / count : null;
}

export interface StandingAttribution {
  playerId: string | null;
  teamId: string | null;
  finalPoints: number;
}

export interface StandingParticipant {
  tournamentId: string;
  playerId: string | null;
  teamId: string | null;
  finalPlacement: number | null;
  prizeWon: number | null;
}

/**
 * Cumule points et statistiques par joueur/équipe, du premier au dernier.
 * Partagé par les classements de saison et le classement général.
 */
export function aggregateStandings(
  attributions: StandingAttribution[],
  participants: StandingParticipant[],
): Aggregate[] {
  // Seuls les bénéficiaires ayant marqué des points figurent au classement
  const groups = new Map<string, Aggregate>();
  for (const a of attributions) {
    const key = beneficiaryKey(a);
    if (!key) continue;
    let g = groups.get(key);
    if (!g) {
      g = {
        playerId: a.playerId,
        teamId: a.teamId,
        totalPoints: 0,
        totalPrizeMoney: 0,
        tournaments: new Set(),
        wins: 0,
        top3Finishes: 0,
        placementSum: 0,
        relativeSum: 0,
        placementCount: 0,
      };
      groups.set(key, g);
    }
    g.totalPoints += a.finalPoints;
  }

  // Statistiques sur l'ensemble des participations fournies
  const byTournament = new Map<string, StandingParticipant[]>();
  for (const p of participants) {
    const list = byTournament.get(p.tournamentId) ?? [];
    list.push(p);
    byTournament.set(p.tournamentId, list);
  }

  for (const [tournamentId, list] of byTournament) {
    for (const e of effectivePlacements(list)) {
      const key = beneficiaryKey(e.participant);
      const g = key ? groups.get(key) : undefined;
      if (!g) continue;
      g.tournaments.add(tournamentId);
      g.totalPrizeMoney += e.participant.prizeWon ?? 0;
      if (e.placement === 1) g.wins += 1;
      if (e.placement <= 3) g.top3Finishes += 1;
      g.placementSum += e.placement;
      g.relativeSum += e.relative;
      g.placementCount += 1;
    }
  }

  // Tri : points, puis victoires, top 3, meilleur placement relatif moyen
  // (relatif = rapporté à la taille du tableau, pour comparer 16 et 32 joueurs)
  return [...groups.values()].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.top3Finishes !== a.top3Finishes) return b.top3Finishes - a.top3Finishes;
    const relA = average(a.relativeSum, a.placementCount) ?? Infinity;
    const relB = average(b.relativeSum, b.placementCount) ?? Infinity;
    return relA - relB;
  });
}

/**
 * Recalcule le classement d'une saison (un jeu, une saison).
 * Renvoie le nombre d'entrées produites.
 */
export async function recalculateSeason(seasonId: string): Promise<number> {
  const season = await db.season.findUnique({
    where: { id: seasonId },
    select: { id: true, gameId: true },
  });
  if (!season) throw new Error("Saison introuvable");

  const attributions = await db.pointAttribution.findMany({
    where: { seasonId },
    select: { tournamentId: true, playerId: true, teamId: true, finalPoints: true },
  });

  // Statistiques sur l'ensemble des participations aux tournois de la saison
  const tournamentIds = [...new Set(attributions.map((a) => a.tournamentId))];
  const participants = tournamentIds.length
    ? await db.tournamentParticipant.findMany({
        where: { tournamentId: { in: tournamentIds } },
        select: { tournamentId: true, playerId: true, teamId: true, finalPlacement: true, prizeWon: true },
      })
    : [];

  const ranked = aggregateStandings(attributions, participants);

  await db.$transaction(async (tx: Tx) => {
    // Mémorise les rangs actuels pour renseigner prevRank
    const previous = await tx.rankingEntry.findMany({
      where: { gameId: season.gameId, seasonId },
      select: { playerId: true, teamId: true, rank: true },
    });
    const prevRankByKey = new Map<string, number | null>();
    for (const p of previous) {
      const key = beneficiaryKey(p);
      if (key) prevRankByKey.set(key, p.rank);
    }

    await tx.rankingEntry.deleteMany({ where: { gameId: season.gameId, seasonId } });

    if (ranked.length > 0) {
      await tx.rankingEntry.createMany({
        data: ranked.map((g, i) => {
          const key = beneficiaryKey(g)!;
          return {
            gameId: season.gameId,
            seasonId,
            playerId: g.playerId,
            teamId: g.teamId,
            totalPoints: g.totalPoints,
            totalPrizeMoney: g.totalPrizeMoney,
            tournamentsPlayed: g.tournaments.size,
            wins: g.wins,
            top3Finishes: g.top3Finishes,
            averagePlacement: average(g.placementSum, g.placementCount),
            averageRelativePlacement: average(g.relativeSum, g.placementCount),
            rank: i + 1,
            prevRank: prevRankByKey.get(key) ?? null,
          };
        }),
      });
    }
  });

  return ranked.length;
}

/**
 * Recalcule toutes les saisons. Renvoie le total d'entrées produites.
 */
export async function recalculateAll(): Promise<{ seasons: number; entries: number }> {
  const seasons = await db.season.findMany({ select: { id: true } });
  let entries = 0;
  for (const s of seasons) {
    entries += await recalculateSeason(s.id);
  }
  return { seasons: seasons.length, entries };
}
