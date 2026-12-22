// ============================================================
// GAMEPEDIA TG — Joueurs d'un jeu
//
// Un joueur « joue » à un jeu s'il a participé à au moins un de ses
// tournois, en solo ou comme membre actif d'une équipe engagée. Les
// profils de jeu (PlayerGameProfile) sont facultatifs : les imports
// de tournois n'en créent pas, on ne s'en sert donc pas ici.
// ============================================================

import { db } from "./prisma";

export interface GamePlayer {
  id: string;
  pseudo: string;
  city: string | null;
  isVerified: boolean;
  tournamentsPlayed: number;
  /** Meilleure place obtenue, null si aucun placement n'est connu. */
  bestPlacement: number | null;
}

type PlayerInfo = Pick<GamePlayer, "id" | "pseudo" | "city" | "isVerified">;

export interface GameParticipation {
  tournamentId: string;
  finalPlacement: number | null;
  player: PlayerInfo | null;
  team: { members: { player: PlayerInfo }[] } | null;
}

/** Regroupe les participations par joueur : les plus assidus d'abord, puis les mieux placés. */
export function aggregateGamePlayers(participations: GameParticipation[]): GamePlayer[] {
  const byId = new Map<string, { info: PlayerInfo; tournaments: Set<string>; best: number | null }>();

  for (const p of participations) {
    const players = p.player ? [p.player] : (p.team?.members.map((m) => m.player) ?? []);
    for (const info of players) {
      const entry = byId.get(info.id) ?? { info, tournaments: new Set<string>(), best: null };
      entry.tournaments.add(p.tournamentId);
      if (p.finalPlacement !== null && (entry.best === null || p.finalPlacement < entry.best)) {
        entry.best = p.finalPlacement;
      }
      byId.set(info.id, entry);
    }
  }

  return [...byId.values()]
    .map(({ info, tournaments, best }) => ({
      ...info,
      tournamentsPlayed: tournaments.size,
      bestPlacement: best,
    }))
    .sort(
      (a, b) =>
        b.tournamentsPlayed - a.tournamentsPlayed ||
        (a.bestPlacement ?? Infinity) - (b.bestPlacement ?? Infinity) ||
        a.pseudo.localeCompare(b.pseudo, "fr"),
    );
}

/** Participations aux tournois d'un ou plusieurs jeux (tous les opus d'une série). */
const inGames = (gameIds: string[]) => ({ tournament: { games: { some: { gameId: { in: gameIds } } } } });

/** Filtre Prisma : joueurs ayant participé, en solo ou en équipe, à un tournoi de ces jeux. */
export const playsGames = (gameIds: string[]) => ({
  OR: [
    { soloTournamentEntries: { some: inGames(gameIds) } },
    { teamMemberships: { some: { isActive: true, team: { tournamentParticipations: { some: inGames(gameIds) } } } } },
  ],
});

export async function getGamePlayers(gameIds: string[]): Promise<GamePlayer[]> {
  const player = { select: { id: true, pseudo: true, city: true, isVerified: true } };
  const participations = await db.tournamentParticipant.findMany({
    where: inGames(gameIds),
    select: {
      tournamentId: true,
      finalPlacement: true,
      player,
      team: { select: { members: { where: { isActive: true }, select: { player } } } },
    },
  });
  return aggregateGamePlayers(participations);
}

/** Nombre de joueurs distincts — même définition que getGamePlayers. */
export function countGamePlayers(gameIds: string[]): Promise<number> {
  return db.player.count({ where: playsGames(gameIds) });
}

/** Ajoute `playerCount` à chaque jeu. */
export function withPlayerCounts<T extends { id: string }>(games: T[]): Promise<(T & { playerCount: number })[]> {
  return Promise.all(games.map(async (g) => ({ ...g, playerCount: await countGamePlayers([g.id]) })));
}
