import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest, withParams } from "@/lib/test/request-helpers";

const dbMock = {
  wagerDeposit: { findUnique: vi.fn(), update: vi.fn() },
  player: { findUnique: vi.fn(), update: vi.fn() },
  notification: { create: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(dbMock)),
};

vi.mock("@/lib/prisma", () => ({ db: dbMock }));
vi.mock("@/lib/auth", () => ({ getAuthUser: vi.fn(), isStaff: (r: string) => r === "ADMIN" }));

const { POST } = await import("./route");
const { getAuthUser } = await import("@/lib/auth");

const call = (action: string) =>
  POST(makeRequest("http://localhost/api/admin/wager-deposits/d1", { action }), withParams("d1"));
const deposit = {
  id: "d1", playerId: "p1", amount: 500, confirmedAt: null,
  wager: { id: "w1", title: "Défi", currency: "XOF" },
};

beforeEach(() => {
  vi.clearAllMocks();
  (getAuthUser as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "a1", username: "root", role: "ADMIN" });
  dbMock.wagerDeposit.findUnique.mockResolvedValue(deposit);
  dbMock.player.findUnique.mockResolvedValue({ userId: "u1", trustScore: 100 });
});

describe("POST /api/admin/wager-deposits/[id]", () => {
  it("refuse un joueur (403)", async () => {
    (getAuthUser as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "u1", role: "PLAYER" });
    expect((await call("REFUNDED")).status).toBe(403);
    expect(dbMock.wagerDeposit.update).not.toHaveBeenCalled();
  });

  it("marque remboursée une mise due, sans toucher au score de confiance", async () => {
    expect((await call("REFUNDED")).status).toBe(200);
    expect(dbMock.wagerDeposit.update).toHaveBeenCalledWith({
      where: { id: "d1", status: { in: ["REFUND_DUE"] } },
      data: { status: "REFUNDED", processedByName: "root", processedAt: expect.any(Date) },
    });
    expect(dbMock.player.update).not.toHaveBeenCalled();
    expect(dbMock.notification.create).toHaveBeenCalledTimes(1);
  });

  it("409 si la mise a déjà été traitée", async () => {
    dbMock.wagerDeposit.update.mockRejectedValueOnce({ code: "P2025" });
    expect((await call("REFUNDED")).status).toBe(409);
  });

  it("rejette un dépôt jamais reçu et baisse le score de confiance", async () => {
    expect((await call("REJECTED")).status).toBe(200);
    expect(dbMock.player.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { paymentDefaults: { increment: 1 }, trustScore: 75 },
    });
  });

  it("refuse de rejeter un dépôt dont la réception a été confirmée (409)", async () => {
    dbMock.wagerDeposit.findUnique.mockResolvedValue({ ...deposit, confirmedAt: new Date() });
    expect((await call("REJECTED")).status).toBe(409);
    expect(dbMock.wagerDeposit.update).not.toHaveBeenCalled();
  });
});
