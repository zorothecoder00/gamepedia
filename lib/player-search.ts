// Recherche de joueurs tolérante : casse, accents, espaces et ponctuation
// sont ignorés ("goalpoacher", "le koro" → "Le Kôrô", "jordy 10" → "Jordy10").

export interface SearchablePlayer {
  pseudo: string;
  name?: string | null;
  aliases: { pseudo: string }[];
}

const stripAccents = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Forme de comparaison : sans accents, espaces ni ponctuation, en minuscules. */
export function normalizeSearch(s: string): string {
  return stripAccents(s).replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Pertinence d'un joueur pour une recherche sur son pseudo principal, ses
 * autres pseudos et son nom : 0 = exact, 1 = début, 2 = contient,
 * 3 = tous les mots présents (ordre libre), null = aucun résultat.
 */
export function playerSearchRank(player: SearchablePlayer, search: string): number | null {
  const query = normalizeSearch(search);
  if (!query) return null;
  const words = search.split(/\s+/).map(normalizeSearch).filter(Boolean);

  let best: number | null = null;
  for (const raw of [player.pseudo, player.name ?? "", ...player.aliases.map((a) => a.pseudo)]) {
    const term = normalizeSearch(raw);
    const rank =
      term === query ? 0
      : term.startsWith(query) ? 1
      : term.includes(query) ? 2
      : words.every((w) => term.includes(w)) ? 3
      : null;
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  return best;
}

/** Autres pseudos à afficher, sans les simples variantes d'écriture (ANDY / Andy). */
export function otherPseudos(player: SearchablePlayer): string[] {
  const seen = new Set([normalizeSearch(player.pseudo)]);
  return player.aliases
    .map((a) => a.pseudo)
    .filter((pseudo) => {
      const key = normalizeSearch(pseudo);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
