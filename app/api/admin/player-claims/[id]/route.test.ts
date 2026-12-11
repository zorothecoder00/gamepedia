import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest } from "@/lib/test/request-helpers";

const dbMock = {
  playerClaim: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  player: { updateMany: vi.fn() },
  notification: { create: vi.fn(), createMany: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (arg: unknown) =>
    typeof arg === "function" ? (arg as (tx: unknown) => unknown)(dbMock) : Promise.all(arg as unknown[]),
  ),
};

vi.mock("@/lib/prisma", () => ({ db: dbMock }));
vi.mock("@/lib/auth", () => ({
  getAuthUser: vi.fn(),
  isStaff: (r: string) => r === "ADMIN" || r === "MODERATOR",
}));

const { POST } = await import("./route");
const { getAuthUser } = await import("@/lib/auth");

const URL = "http://localhost/api/admin/player-claims/c1";
const params = { params: Promise.resolve({ id: "c1" }) };
const pendingClaim = {
  id: "c1",
  status: "PENDING",
  player: { id: "p1", pseudo: "Le Kokou", userId: null },
  user: { id: "u1", username: "kokou", player: null },
};

beforeEach(() => {
  vi.clearAllMocks();
  (getAuthUser as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
  dbMock.playerClaim.findUnique.mockResolvedValue(pendingClaim);
  dbMock.playerClaim.findMany.mockResolvedValue([]);
  dbMock.player.updateMany.mockResolvedValue({ count: 1 });
});

describe("POST /api/admin/player-claims/[id]", () => {
  it("réservé au staff (403)", async () => {
    (getAuthUser as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "u9", role: "PLAYER" });
    const res = await POST(makeRequest(URL, { action: "approve" }), params);
    expect(res.status).toBe(403);
  });

  it("approuve : rattache le compte et vérifie le joueur", async () => {
    const res = await POST(makeRequest(URL, { action: "approve" }), params);
    expect(res.status).toBe(200);
    expect(dbMock.player.updateMany).toHaveBeenCalledWith({
      where: { id: "p1", userId: null },
      data: { userId: "u1", isVerified: true },
    });
    expect(dbMock.playerClaim.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "c1" }, data: expect.objectContaining({ status: "APPROVED" }) }),
    );
  });

  it("approuve : refuse les demandes concurrentes et prévient leurs auteurs", async () => {
    dbMock.playerClaim.findMany.mockResolvedValue([{ id: "c2", userId: "u2", playerId: "p1" }]);
    await POST(makeRequest(URL, { action: "approve" }), params);
    expect(dbMock.playerClaim.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["c2"] } }, data: expect.objectContaining({ status: "REJECTED" }) }),
    );
    expect(dbMock.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: "u2" })],
    });
  });

  it("approuve : refuse si le joueur est déjà rattaché", async () => {
    dbMock.playerClaim.findUnique.mockResolvedValue({
      ...pendingClaim, player: { ...pendingClaim.player, userId: "autre" },
    });
    const res = await POST(makeRequest(URL, { action: "approve" }), params);
    expect(res.status).toBe(400);
    expect(dbMock.player.updateMany).not.toHaveBeenCalled();
  });

  it("approuve : 400 si un autre admin a rattaché le joueur entre-temps", async () => {
    dbMock.player.updateMany.mockResolvedValue({ count: 0 });
    const res = await POST(makeRequest(URL, { action: "approve" }), params);
    expect(res.status).toBe(400);
  });

  it("refuse : passe la demande en REJECTED sans toucher au joueur", async () => {
    const res = await POST(makeRequest(URL, { action: "reject", note: "Pas de preuve" }), params);
    expect(res.status).toBe(200);
    expect(dbMock.playerClaim.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "REJECTED", reviewNote: "Pas de preuve" }) }),
    );
    expect(dbMock.player.updateMany).not.toHaveBeenCalled();
  });

  it("une demande déjà traitée ne peut pas l'être à nouveau", async () => {
    dbMock.playerClaim.findUnique.mockResolvedValue({ ...pendingClaim, status: "APPROVED" });
    const res = await POST(makeRequest(URL, { action: "reject" }), params);
    expect(res.status).toBe(400);
  });
});
