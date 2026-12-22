// ============================================================
// GAMEPEDIA TG — Jeux et séries (accès base)
// ============================================================

import type { Game } from "@prisma/client";
import { db } from "./prisma";
import { findSeries, groupGames, seriesOf, type GameSeries } from "./game-series";
import { countGamePlayers } from "./game-players";

/** Un opus, tel qu'affiché dans la galerie de jaquettes d'une série. */
export interface Opus {
  slug: string;
  name: string;
  coverImage: string | null;
  tournamentCount: number;
}

/** Un jeu du catalogue : un jeu seul, ou une série avec tous ses opus. */
export interface CatalogGame {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  genre: string | null;
  format: string;
  platforms: string | null;
  publisher: string | null;
  logo: string | null;
  coverImage: string | null;
  playerCount: number;
  tournamentCount: number;
  /** Du plus récent au plus ancien ; vide pour un jeu hors série. */
  opuses: Opus[];
}

type GameWithCount = Game & { _count: { tournamentGames: number } };

const WITH_COUNT = { _count: { select: { tournamentGames: true } } };

async function toCatalogGame(series: GameSeries | null, games: GameWithCount[]): Promise<CatalogGame> {
  const [latest] = games;
  const ids = games.map((g) => g.id);
  const [playerCount, tournamentCount] = await Promise.all([
    countGamePlayers(ids),
    // Compté sur les tournois : un tournoi multi-opus ne compte qu'une fois
    db.tournament.count({ where: { games: { some: { gameId: { in: ids } } } } }),
  ]);
  const platforms = new Set(games.flatMap((g) => g.platforms?.split(",").map((p) => p.trim()) ?? []));
  return {
    id: series?.slug ?? latest.id,
    slug: series?.slug ?? latest.slug,
    name: series?.name ?? latest.name,
    description: series?.description ?? latest.description,
    genre: latest.genre,
    format: latest.format,
    platforms: [...platforms].join(",") || null,
    publisher: latest.publisher,
    logo: latest.logo,
    coverImage: latest.coverImage,
    playerCount,
    tournamentCount,
    opuses: series
      ? games.map((g) => ({
          slug: g.slug, name: g.name, coverImage: g.coverImage, tournamentCount: g._count.tournamentGames,
        }))
      : [],
  };
}

/** Jeux actifs, les opus d'une même série regroupés en une seule entrée. */
export async function getCatalog(): Promise<CatalogGame[]> {
  const games = await db.game.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, include: WITH_COUNT });
  return Promise.all(groupGames(games).map((g) => toCatalogGame(g.series, g.games)));
}

/** Une série par son slug ; null si ce n'est pas une série ou qu'elle n'a aucun opus actif. */
export async function getSeriesGame(slug: string): Promise<CatalogGame | null> {
  const series = findSeries(slug);
  if (!series) return null;
  const games = await db.game.findMany({ where: { isActive: true }, include: WITH_COUNT });
  const group = groupGames(games).find((g) => g.series === series);
  return group ? toCatalogGame(series, group.games) : null;
}

/** Ids des jeux désignés par un slug : tous les opus pour une série, sinon le jeu. Vide si inconnu. */
export async function resolveGameIds(slug: string): Promise<string[]> {
  const series = findSeries(slug);
  if (!series) {
    const game = await db.game.findUnique({ where: { slug }, select: { id: true } });
    return game ? [game.id] : [];
  }
  const games = await db.game.findMany({ select: { id: true, slug: true } });
  return games.filter((g) => seriesOf(g.slug) === series).map((g) => g.id);
}
