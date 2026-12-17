// ============================================================
// GAMEPEDIA TG — Placements effectifs d'un tournoi
//
// Challonge ne publie souvent qu'un top 5 ou top 8 : les autres
// participants ont un finalPlacement nul. Pour les statistiques
// (placement moyen, tournois joués), on leur attribue la tranche
// qui suit le dernier rang connu, à la manière de Liquipedia :
// top 8 connu sur 16 → les 8 autres sont « 9e–16e », comptés 9e
// (haut de tranche, comme Challonge le fait pour les ex æquo).
//
// Ces placements servent aux statistiques uniquement, jamais aux
// points : on ne sait pas qui, dans la tranche, aurait fini 9e.
//
// Pour comparer des tournois de tailles différentes, on calcule
// aussi un placement relatif = placement / nombre de participants
// (« top X % ») : 17e sur 32 → 0,53 ; 16e sur 16 → 1,00.
// ============================================================

export interface PlacementInput {
  finalPlacement: number | null;
}

export interface EffectivePlacement<T> {
  participant: T;
  /** Placement réel, ou haut de la tranche des non classés. */
  placement: number;
  /** true si le placement vient de la tranche et non de Challonge. */
  estimated: boolean;
  /** Nombre de participants du tournoi. */
  fieldSize: number;
  /** placement / fieldSize, dans ]0, 1] : plus c'est bas, mieux c'est. */
  relative: number;
}

/**
 * Calcule le placement effectif de chaque participant d'un tournoi.
 * Renvoie une liste vide si aucun placement n'est connu (tournoi
 * pas encore terminé ou résultats non saisis).
 */
export function effectivePlacements<T extends PlacementInput>(
  participants: T[],
): EffectivePlacement<T>[] {
  const fieldSize = participants.length;
  const known = participants
    .map((p) => p.finalPlacement)
    .filter((p): p is number => p !== null);
  if (known.length === 0) return [];

  // Les non classés partagent la place qui suit le dernier rang connu,
  // bornée à la taille du tableau si les données sont incohérentes.
  const trancheStart = Math.min(Math.max(...known) + 1, fieldSize);

  return participants.map((participant) => {
    const estimated = participant.finalPlacement === null;
    const placement = estimated ? trancheStart : participant.finalPlacement!;
    return {
      participant,
      placement,
      estimated,
      fieldSize,
      relative: placement / fieldSize,
    };
  });
}
