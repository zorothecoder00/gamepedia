import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Prisma } from "@prisma/client";
import { advancePlayers, nextByPosition } from "./bracket-advance";

const m = (id: string, round: number, matchNumber: number) => ({ id, round, matchNumber });
const regular = [m("q1", 1, 1), m("q2", 1, 2), m("q3", 1, 3), m("q4", 1, 4), m("s1", 2, 5), m("s2", 2, 6), m("f", 3, 7)];

describe("nextByPosition", () => {
  it("suit un tableau régulier", () => {
    expect(nextByPosition(regular, "q1")).toEqual({ matchId: "s1", slot: 1 });
    expect(nextByPosition(regular, "q4")).toEqual({ matchId: "s2", slot: 2 });
    expect(nextByPosition(regular, "s2")).toEqual({ matchId: "f", slot: 2 });
  });
  it("ne devine pas : finale, exemptions, tableau loser", () => {
    expect(nextByPosition(regular, "f")).toBeNull();
    expect(nextByPosition([m("a", 1, 1), m("b", 2, 2), m("c", 2, 3)], "a")).toBeNull();
    expect(nextByPosition([m("a", -1, 1), m("b", -1, 2), m("c", -2, 3)], "a")).toBeNull();
  });
});

describe("advancePlayers", () => {
  const tx = {
    match: { findUnique: vi.fn(), findMany: vi.fn() },
    matchParticipant: { create: vi.fn(), deleteMany: vi.fn() },
  };
  const run = async (winnerId: string | null) => (await runBoth(winnerId)).winnerTo;
  const runBoth = (winnerId: string | null, loserNextMatchId: string | null = null) =>
    advancePlayers(tx as unknown as Prisma.TransactionClient, {
      id: "m1", stageId: "s", nextMatchId: "m2", nextMatchSlot: 2, loserNextMatchId, loserNextMatchSlot: 1, stage: { format: "DOUBLE_ELIMINATION" },
      participants: [
        { id: "a", teamId: null, playerId: "p1" },
        { id: "b", teamId: null, playerId: "p2" },
      ],
    }, winnerId);
  const next = (status: string, players: [string, number][]) =>
    tx.match.findUnique.mockResolvedValue({
      matchNumber: 9, status,
      participants: players.map(([playerId, slot]) => ({ id: `n-${playerId}`, teamId: null, playerId, slot })),
    });
  beforeEach(() => vi.clearAllMocks());

  it("place le vainqueur à sa place", async () => {
    next("SCHEDULED", [["p8", 1]]);
    expect(await run("a")).toEqual({ matchNumber: 9 });
    expect(tx.matchParticipant.create).toHaveBeenCalledWith({
      data: { matchId: "m2", teamId: null, playerId: "p1", slot: 2 },
    });
  });
  it("ne change rien si le même vainqueur est réenregistré, même match suivant joué", async () => {
    next("COMPLETED", [["p8", 1], ["p1", 2]]);
    expect(await run("a")).toEqual({ matchNumber: 9 });
    expect(tx.matchParticipant.create).not.toHaveBeenCalled();
  });
  it("remplace l'ancien qualifié après correction", async () => {
    next("SCHEDULED", [["p1", 2]]);
    await run("b");
    expect(tx.matchParticipant.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["n-p1"] } } });
    expect(tx.matchParticipant.create.mock.calls[0][0].data.playerId).toBe("p2");
  });
  it("retire le qualifié sans vainqueur", async () => {
    next("SCHEDULED", [["p1", 2]]);
    expect(await run(null)).toBeNull();
    expect(tx.matchParticipant.deleteMany).toHaveBeenCalled();
    expect(tx.matchParticipant.create).not.toHaveBeenCalled();
  });
  it("refuse la correction si le match suivant est joué", async () => {
    next("COMPLETED", [["p8", 1], ["p1", 2]]);
    await expect(run("b")).rejects.toThrow("#9");
    expect(tx.matchParticipant.deleteMany).not.toHaveBeenCalled();
  });
  it("descend le perdant dans son match, et échange les deux après correction", async () => {
    next("SCHEDULED", []);
    expect(await runBoth("a", "l1")).toEqual({ winnerTo: { matchNumber: 9 }, loserTo: { matchNumber: 9 } });
    expect(tx.matchParticipant.create).toHaveBeenCalledWith({
      data: { matchId: "l1", teamId: null, playerId: "p2", slot: 1 },
    });
    vi.clearAllMocks();
    tx.match.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      matchNumber: 9, status: "SCHEDULED",
      participants: [where.id === "l1"
        ? { id: "old-l", teamId: null, playerId: "p2", slot: 1 }
        : { id: "old-w", teamId: null, playerId: "p1", slot: 2 }],
    }));
    await runBoth("b", "l1");
    expect(tx.matchParticipant.create.mock.calls.map((c) => [c[0].data.matchId, c[0].data.playerId]))
      .toEqual([["m2", "p2"], ["l1", "p1"]]);
  });
  it("garde le perdant revenu en grande finale par le tableau loser", async () => {
    next("COMPLETED", [["p2", 1], ["p1", 2]]);
    expect(await run("a")).toEqual({ matchNumber: 9 });
    expect(tx.matchParticipant.deleteMany).not.toHaveBeenCalled();
  });
  it("refuse d'écraser un autre participant", async () => {
    next("SCHEDULED", [["p8", 2]]);
    await expect(run("a")).rejects.toThrow("autre participant");
  });
});
