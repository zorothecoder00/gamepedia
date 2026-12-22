// ============================================================
// GAMEPEDIA TG — Classement général FIFA / EA Sports FC
//
// Cumule les points de tous les opus de la série, toutes saisons
// confondues. Calculé à la demande depuis les PointAttribution : il
// suit donc automatiquement chaque nouveau tournoi et chaque nouvel opus.
// ============================================================

import { db } from "./prisma";
import { aggregateStandings, average, type StandingAttribution, type StandingParticipant } from "./rankings";

/** Les opus de la série se reconnaissent à leur slug (fifa-23, ea-sports-fc-26…). */
export const FOOTBALL_SERIES = {
  OR: [{ slug: { startsWith: "fifa-" } }, { slug: { startsWith: "ea-sports-fc-" } }],
};

/** fifa-23 → 23, ea-sports-fc-26 → 26 : l'ordre de sortie des opus. */
const opusNumber = (slug: string) => Number(slug.split("-").pop());

export interface GeneralRankingEntry {
  rank: number;
  player: { pseudo: string; city: string | null };
  totalPoints: number;
  wins: number;
  top3Finishes: number;
  tournamentsPlayed: number;
  averagePlacement: number | null;
  /** Opus joués, du plus ancien au plus récent. */
  games: { slug: string; name: string }[];
}

export interface SeriesTournament {
  id: string;
  games: { game: { slug: string; name: string } }[];
}

export function buildGeneralRanking(
  attributions: StandingAttribution[],
  participants: StandingParticipant[],
  tournaments: SeriesTournament[],
  players: Map<string, { pseudo: string; city: string | null }>,
): GeneralRankingEntry[] {
  return aggregateStandings(attributions, participants).flatMap((g, i) => {
    const player = g.playerId ? players.get(g.playerId) : undefined;
    if (!player) return [];
    const games = new Map<string, { slug: string; name: string }>();
    for (const t of tournaments) {
      if (!g.tournaments.has(t.id)) continue;
      for (const { game } of t.games) games.set(game.slug, game);
    }
    return [{
      rank: i + 1,
      player,
      totalPoints: g.totalPoints,
      wins: g.wins,
      top3Finishes: g.top3Finishes,
      tournamentsPlayed: g.tournaments.size,
      averagePlacement: average(g.placementSum, g.placementCount),
      games: [...games.values()].sort((a, b) => opusNumber(a.slug) - opusNumber(b.slug)),
    }];
  });
}

export async function getGeneralRanking(): Promise<GeneralRankingEntry[]> {
  const inSeries = { games: { some: { game: FOOTBALL_SERIES } }, pointAttributions: { some: {} } };

  const [attributions, participants, tournaments] = await Promise.all([
    db.pointAttribution.findMany({
      where: { playerId: { not: null }, tournament: inSeries },
      select: { playerId: true, teamId: true, finalPoints: true, player: { select: { pseudo: true, city: true } } },
    }),
    db.tournamentParticipant.findMany({
      where: { tournament: inSeries },
      select: { tournamentId: true, playerId: true, teamId: true, finalPlacement: true, prizeWon: true },
    }),
    db.tournament.findMany({
      where: inSeries,
      select: {
        id: true,
        games: { where: { game: FOOTBALL_SERIES }, select: { game: { select: { slug: true, name: true } } } },
      },
    }),
  ]);

  const players = new Map(attributions.flatMap((a) => (a.playerId && a.player ? [[a.playerId, a.player] as const] : [])));
  return buildGeneralRanking(attributions, participants, tournaments, players);
}
