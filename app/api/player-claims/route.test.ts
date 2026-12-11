import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest } from "@/lib/test/request-helpers";

const dbMock = {
  player: { findUnique: vi.fn() },
  playerClaim: { findFirst: vi.fn(), create: vi.fn() },
};

vi.mock("@/lib/prisma", () => ({ db: dbMock }));
vi.mock("@/lib/auth", () => ({ getAuthUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => true) }));

const { POST } = await import("./route");
const { getAuthUser } = await import("@/lib/auth");

const URL = "http://localhost/api/player-claims";

// player.findUnique sert deux fois : joueur du compte (where.userId) et cible (where.id)
const mockPlayers = (own: unknown, target: unknown) =>
  dbMock.player.findUnique.mockImplementation(({ where }: { where: { userId?: string } }) =>
    Promise.resolve(where.userId ? own : target),
  );

beforeEach(() => {
  vi.clearAllMocks();
  (getAuthUser as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "u1", role: "VISITOR" });
  mockPlayers(null, { userId: null });
  dbMock.playerClaim.findFirst.mockResolvedValue(null);
  dbMock.playerClaim.create.mockResolvedValue({ id: "c1", status: "PENDING" });
});

describe("POST /api/player-claims", () => {
  it("exige d'être connecté (401)", async () => {
    (getAuthUser as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    const res = await POST(makeRequest(URL, { playerId: "p1" }));
    expect(res.status).toBe(401);
  });

  it("crée une demande en attente", async () => {
    const res = await POST(makeRequest(URL, { playerId: "p1", message: "c'est moi" }));
    expect(res.status).toBe(201);
    expect(dbMock.playerClaim.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { userId: "u1", playerId: "p1", message: "c'est moi" } }),
    );
  });

  it("refuse si le compte a déjà un joueur", async () => {
    mockPlayers({ id: "pX" }, { userId: null });
    const res = await POST(makeRequest(URL, { playerId: "p1" }));
    expect(res.status).toBe(400);
    expect(dbMock.playerClaim.create).not.toHaveBeenCalled();
  });

  it("refuse une seconde demande en attente", async () => {
    dbMock.playerClaim.findFirst.mockResolvedValue({ id: "c0" });
    const res = await POST(makeRequest(URL, { playerId: "p1" }));
    expect(res.status).toBe(400);
  });

  it("refuse un joueur déjà rattaché", async () => {
    mockPlayers(null, { userId: "autre" });
    const res = await POST(makeRequest(URL, { playerId: "p1" }));
    expect(res.status).toBe(400);
  });
});
