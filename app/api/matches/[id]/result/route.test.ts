import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest, withParams } from "@/lib/test/request-helpers";

const dbMock = {
  match: { findUnique: vi.fn(), findMany: vi.fn(async () => []), update: vi.fn() },
  matchParticipant: { update: vi.fn(), updateMany: vi.fn() },
  tournamentStage: { findMany: vi.fn(async () => []) },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(),
};

vi.mock("@/lib/prisma", () => ({ db: dbMock }));
vi.mock("@/lib/auth", () => ({
  getAuthUser: vi.fn(async () => ({ id: "u1", username: "admin", role: "ADMIN" })),
  isStaff: (role: string) => role === "ADMIN" || role === "MODERATOR",
}));

const { POST } = await import("./route");

const post = (participants: unknown) =>
  POST(makeRequest("http://localhost/api/matches/m1/result", { participants }), withParams("m1"));

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation(async (fn: (tx: typeof dbMock) => unknown) => fn(dbMock));
  dbMock.match.update.mockResolvedValue({ id: "m1" });
  // Tournoi solo : des joueurs, aucune équipe
  dbMock.match.findUnique.mockResolvedValue({
    id: "m1",
    participants: [
      { id: "a", teamId: null, playerId: "p1" },
      { id: "b", teamId: null, playerId: "p2" },
    ],
    stage: { format: "ROUND_ROBIN", tournament: { name: "LTES" } },
  });
});

describe("POST /api/matches/[id]/result — match solo", () => {
  it("enregistre les scores et désigne le vainqueur", async () => {
    const res = await post([{ id: "a", score: 1 }, { id: "b", score: 3 }]);
    expect(res.status).toBe(200);
    expect(dbMock.matchParticipant.update).toHaveBeenCalledWith({
      where: { id: "a" }, data: { score: 1, isForfeit: false, isWinner: false },
    });
    expect(dbMock.matchParticipant.update).toHaveBeenCalledWith({
      where: { id: "b" }, data: { score: 3, isForfeit: false, isWinner: true },
    });
  });

  it("donne la victoire à l'adversaire en cas de forfait", async () => {
    const res = await post([{ id: "a", score: null, isForfeit: true }, { id: "b", score: null }]);
    expect(res.status).toBe(200);
    expect(dbMock.matchParticipant.update).toHaveBeenCalledWith({
      where: { id: "b" }, data: { score: null, isForfeit: false, isWinner: true },
    });
    expect(dbMock.match.update.mock.calls[0][0].data.status).toBe("FORFEITED");
  });
});
