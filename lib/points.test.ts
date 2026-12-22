import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = {
  tournament: { findUnique: vi.fn() },
  tournamentParticipant: { count: vi.fn() },
  season: { findFirst: vi.fn() },
  pointRule: { findMany: vi.fn() },
  pointAttribution: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(),
};
const recalculateSeason = vi.fn();

vi.mock("./prisma", () => ({ db: dbMock }));
vi.mock("./rankings", () => ({ recalculateSeason }));

const { autoAttributePoints } = await import("./points");
const run = () => autoAttributePoints("t1", { id: "u1", username: "admin" });

beforeEach(() => {
  vi.resetAllMocks();
  dbMock.$transaction.mockImplementation(async (fn: (tx: typeof dbMock) => unknown) => fn(dbMock));
  dbMock.tournamentParticipant.count.mockResolvedValue(2);
  dbMock.tournament.findUnique.mockResolvedValue({
    id: "t1", name: "LTES", tier: "C", startDate: new Date(), games: [{ gameId: "g1" }],
    participants: [
      { playerId: "p1", teamId: null, finalPlacement: 1, prizeWon: null },
      { playerId: "p2", teamId: null, finalPlacement: 2, prizeWon: null },
    ],
  });
  dbMock.season.findFirst.mockResolvedValue({ id: "s1" });
  dbMock.pointRule.findMany.mockResolvedValue([
    { placement: 1, pointsAwarded: 100, formatMultiplier: 1.5, seasonId: null },
  ]);
});

describe("autoAttributePoints", () => {
  it("attribue les points et recalcule la saison", async () => {
    expect(await run()).toEqual({ pointsCreated: 1, pointsWarning: null });
    expect(dbMock.pointAttribution.createMany.mock.calls[0][0].data).toMatchObject([{ playerId: "p1", finalPoints: 150 }]);
    expect(recalculateSeason).toHaveBeenCalledWith("s1");
  });
  it("signale une saison ou un barème manquant sans toucher aux points", async () => {
    dbMock.pointRule.findMany.mockResolvedValue([]);
    expect((await run()).pointsWarning).toContain("barème");
    dbMock.season.findFirst.mockResolvedValue(null);
    expect((await run()).pointsWarning).toContain("saison");
    expect(dbMock.pointAttribution.deleteMany).not.toHaveBeenCalled();
  });
  it("retire les points si le résultat final est effacé", async () => {
    dbMock.tournamentParticipant.count.mockResolvedValue(0);
    dbMock.pointAttribution.findMany.mockResolvedValue([{ seasonId: "s1" }, { seasonId: "s1" }]);
    expect(await run()).toEqual({ pointsCreated: 0, pointsWarning: null });
    expect(dbMock.pointAttribution.deleteMany).toHaveBeenCalledWith({ where: { tournamentId: "t1" } });
    expect(recalculateSeason).toHaveBeenCalledTimes(1);
  });
  it("ne lève pas d'erreur en cas de panne", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    dbMock.tournament.findUnique.mockRejectedValue(new Error("db"));
    expect((await run()).pointsWarning).toContain("inattendue");
  });
});
