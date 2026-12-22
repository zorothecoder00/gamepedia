// ============================================================
// GAMEPEDIA TG — Séries de jeux
//
// Certains jeux sortent un nouvel opus chaque année (FIFA 23, EA Sports
// FC 26…). En base, chaque opus reste un Game : tournois, saisons et
// points y sont rattachés. Les pages générales, elles, n'affichent que
// la série. Un nouvel opus rejoint sa série tout seul, par son slug.
//
// Fonctions pures, utilisables côté client. Accès base : lib/games.ts.
// ============================================================

export interface GameSeries {
  slug: string;
  name: string;
  description: string;
  /** Slug d'un opus ; le premier groupe capture son numéro. */
  opusPattern: RegExp;
  /** Tag d'article (sans espaces ni ponctuation) ; le premier groupe capture l'opus, s'il est précisé. */
  tagPattern: RegExp;
}

export const GAME_SERIES: GameSeries[] = [
  {
    slug: "ea-fc",
    name: "EA FC / FIFA",
    description: "La simulation de football d'EA Sports, de FIFA à EA Sports FC : une seule scène, tous les opus.",
    opusPattern: /^(?:fifa|ea-sports-fc|ea-fc|eafc|fc)-(\d+)$/,
    tagPattern: /^(?:fifa|easportsfc|eafc|fc)(\d*)$/,
  },
];

export const FOOTBALL_SERIES = GAME_SERIES[0];

/** La série dont c'est le slug (ea-fc), sinon undefined. */
export const findSeries = (slug: string) => GAME_SERIES.find((s) => s.slug === slug);

/** La série à laquelle appartient un opus (fifa-23 → ea-fc), sinon undefined. */
export const seriesOf = (gameSlug: string) => GAME_SERIES.find((s) => s.opusPattern.test(gameSlug));

/** fifa-23 → 23, ea-sports-fc-26 → 26 : l'ordre de sortie des opus. */
export const opusNumber = (gameSlug: string) => Number(seriesOf(gameSlug)?.opusPattern.exec(gameSlug)?.[1] ?? 0);

/** "EA Sports FC 25" → "FC 25" */
export const shortGameName = (name: string) => name.replace("EA Sports ", "");

const compact = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Un tag d'article, saisi librement ("FC 26", "fifa23", "Free Fire"),
 * désigne-t-il ce jeu, cet opus ou cette série ?
 */
export function tagMatchesGame(tag: string, gameSlug: string): boolean {
  const key = compact(tag);
  const series = findSeries(gameSlug);
  if (series) return series.tagPattern.test(key);
  const opusOf = seriesOf(gameSlug);
  if (opusOf) return Number(opusOf.tagPattern.exec(key)?.[1] || NaN) === opusNumber(gameSlug);
  return key === compact(gameSlug);
}

export type GameGroup<T> =
  | { series: GameSeries; games: T[] }
  | { series: null; games: [T] };

/**
 * Regroupe les opus d'une même série, du plus récent au plus ancien.
 * Une série prend la place de son premier opus dans la liste.
 */
export function groupGames<T extends { slug: string }>(games: T[]): GameGroup<T>[] {
  const groups: GameGroup<T>[] = [];
  const bySeries = new Map<string, T[]>();
  for (const game of games) {
    const series = seriesOf(game.slug);
    if (!series) {
      groups.push({ series: null, games: [game] });
      continue;
    }
    const opuses = bySeries.get(series.slug);
    if (opuses) {
      opuses.push(game);
    } else {
      const created = [game];
      bySeries.set(series.slug, created);
      groups.push({ series, games: created });
    }
  }
  for (const opuses of bySeries.values()) opuses.sort((a, b) => opusNumber(b.slug) - opusNumber(a.slug));
  return groups;
}
