import { describe, it, expect } from "vitest";
import { effectivePlacements } from "./placements";

function field(size: number, knownTop: number) {
  return Array.from({ length: size }, (_, i) => ({
    id: i + 1,
    finalPlacement: i < knownTop ? i + 1 : null,
  }));
}

describe("effectivePlacements", () => {
  it("garde les placements connus tels quels", () => {
    const res = effectivePlacements(field(8, 8));
    expect(res.map((r) => r.placement)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(res.every((r) => !r.estimated)).toBe(true);
  });

  it("place les non classés en haut de la tranche suivant le dernier rang connu", () => {
    const res = effectivePlacements(field(16, 8));
    const unranked = res.filter((r) => r.estimated);
    expect(unranked).toHaveLength(8);
    expect(unranked.every((r) => r.placement === 9)).toBe(true);
  });

  it("respecte les ex æquo de Challonge (5e partagée)", () => {
    const res = effectivePlacements([
      { finalPlacement: 1 },
      { finalPlacement: 2 },
      { finalPlacement: 3 },
      { finalPlacement: 4 },
      { finalPlacement: 5 },
      { finalPlacement: 5 },
      { finalPlacement: null },
      { finalPlacement: null },
    ]);
    expect(res.slice(6).map((r) => r.placement)).toEqual([6, 6]);
  });

  it("renvoie une liste vide si aucun placement n'est connu", () => {
    expect(effectivePlacements(field(16, 0))).toEqual([]);
  });

  it("normalise par la taille du tableau : 17e/32 vaut mieux que 16e/16", () => {
    const big = effectivePlacements(field(32, 16)).find((r) => r.estimated)!;
    const small = effectivePlacements(field(16, 16))[15];
    expect(big.placement).toBe(17);
    expect(small.placement).toBe(16);
    expect(big.relative).toBeLessThan(small.relative);
  });

  it("cas champion + éliminé en poule sur 16", () => {
    const champion = effectivePlacements(field(16, 8))[0];
    const out = effectivePlacements(field(16, 8))[15];
    expect((champion.placement + out.placement) / 2).toBe(5);
    expect((champion.relative + out.relative) / 2).toBeCloseTo((1 / 16 + 9 / 16) / 2);
  });
});
