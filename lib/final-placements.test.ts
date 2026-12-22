import { describe, it, expect, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { bracketPlacements, syncPlacements, type PlacementMatch, type PlacementStage } from "./final-placements";

/** Match joué : le premier joueur l'emporte. */
const m = (matchNumber: number, round: number, winner: string, loser: string): PlacementMatch => ({
  matchNumber, round, status: "COMPLETED",
  participants: [
    { teamId: null, playerId: winner, isWinner: true },
    { teamId: null, playerId: loser, isWinner: false },
  ],
});
const stage = (format: string, stageNumber: number, matches: PlacementMatch[]): PlacementStage => ({ format, stageNumber, matches });
const compute = (...stages: PlacementStage[]) => {
  const r = bracketPlacements(stages);
  return r && Object.fromEntries(r);
};

const semis = [m(1, 1, "A", "B"), m(2, 1, "C", "D")];
const final = m(3, 2, "A", "C");
const pending: PlacementMatch = { ...final, status: "SCHEDULED" };

describe("bracketPlacements — élimination directe", () => {
  it("classe les demi-finalistes ex æquo sans petite finale", () => {
    expect(compute(stage("SINGLE_ELIMINATION", 1, [...semis, final]))).toEqual({ A: 1, C: 2, B: 3, D: 3 });
  });
  it("départage 3e et 4e, dans la même phase ou une phase à part", () => {
    const expected = { A: 1, C: 2, D: 3, B: 4 };
    const third = m(4, 2, "D", "B");
    expect(compute(stage("SINGLE_ELIMINATION", 1, [...semis, final, third]))).toEqual(expected);
    expect(compute(stage("SINGLE_ELIMINATION", 1, [...semis, final]), stage("SINGLE_ELIMINATION", 2, [third]))).toEqual(expected);
  });
  it("ignore les éliminés en poules", () => {
    expect(compute(stage("ROUND_ROBIN", 1, [m(1, 1, "A", "Z")]), stage("SINGLE_ELIMINATION", 2, [...semis, final])))
      .not.toHaveProperty("Z");
  });
  it("attend la fin du bracket et ne calcule pas un championnat", () => {
    expect(compute(stage("SINGLE_ELIMINATION", 1, [...semis, pending]))).toBeNull();
    expect(compute(stage("ROUND_ROBIN", 1, semis))).toBeNull();
  });
});

describe("bracketPlacements — double élimination", () => {
  const base = [
    m(1, 1, "A", "B"), m(2, 1, "C", "D"),
    m(3, -1, "B", "D"), m(4, 2, "A", "C"), m(5, -2, "C", "B"),
  ];
  const of = (...finals: PlacementMatch[]) => compute(stage("DOUBLE_ELIMINATION", 1, [...base, ...finals]));

  it("classe selon le tour de sortie du tableau loser", () => {
    expect(of(m(6, 3, "A", "C"))).toEqual({ A: 1, C: 2, B: 3, D: 4 });
  });
  it("n'attend la revanche que si le joueur du loser gagne", () => {
    const replay = { ...m(7, 3, "A", "C"), status: "SCHEDULED" };
    expect(of(m(6, 3, "A", "C"), replay)).toEqual({ A: 1, C: 2, B: 3, D: 4 });
    expect(of(m(6, 3, "C", "A"), replay)).toBeNull();
    expect(of(m(6, 3, "C", "A"), m(7, 3, "A", "C"))).toEqual({ A: 1, C: 2, B: 3, D: 4 });
  });
});

describe("syncPlacements", () => {
  const sync = async (matches: PlacementMatch[], before: Map<string, number> | null, stored: Record<string, number | null>) => {
    const updateMany = vi.fn();
    const tx = {
      tournamentStage: { findMany: async () => [stage("SINGLE_ELIMINATION", 1, matches)] },
      tournamentParticipant: {
        findMany: async () =>
          Object.entries(stored).map(([id, finalPlacement]) => ({ id, teamId: null, playerId: id, finalPlacement })),
        updateMany,
      },
    };
    await syncPlacements(tx as unknown as Prisma.TransactionClient, "t", before);
    const result = { ...stored };
    for (const [{ where, data }] of updateMany.mock.calls) for (const id of where.id.in) result[id] = data.finalPlacement;
    return result;
  };
  const done = new Map([["A", 1], ["C", 2], ["B", 3], ["D", 3]]);

  it("remplit à la fin du bracket", async () => {
    expect(await sync([...semis, final], null, { A: null, B: null, C: null, D: null })).toEqual({ A: 1, B: 3, C: 2, D: 3 });
  });
  it("garde un placement corrigé à la main", async () => {
    expect(await sync([...semis, m(3, 2, "C", "A")], done, { A: 1, B: 3, C: 2, D: 4 })).toEqual({ A: 2, B: 3, C: 1, D: 4 });
  });
  it("efface ses calculs si la finale est réinitialisée", async () => {
    expect(await sync([...semis, pending], done, { A: 1, B: 3, C: 2, D: 4 })).toEqual({ A: null, B: null, C: null, D: 4 });
  });
});
