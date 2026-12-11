import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest } from "@/lib/test/request-helpers";

const dbMock = {
  user: {
    findFirst: vi.fn(),
    create: vi.fn(),
    count: vi.fn(),
  },
  player: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  playerClaim: {
    create: vi.fn(),
  },
  $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(dbMock)),
};

vi.mock("@/lib/prisma", () => ({ db: dbMock }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => true), getClientIp: vi.fn(() => "127.0.0.1") }));
vi.mock("@/lib/auth", () => ({ hashPassword: vi.fn(async (p: string) => `hashed:${p}`) }));
vi.mock("@/lib/email-verification", () => ({ issueEmailVerificationToken: vi.fn() }));
vi.mock("@/lib/mailer", () => ({ sendVerificationEmail: vi.fn() }));

const { POST } = await import("./route");
const { checkRateLimit } = await import("@/lib/rate-limit");
const { issueEmailVerificationToken } = await import("@/lib/email-verification");
const { sendVerificationEmail } = await import("@/lib/mailer");

const validBody = { email: "nouveau@x.com", username: "NouveauJoueur", password: "motdepasse123" };

beforeEach(() => {
  vi.clearAllMocks();
  (checkRateLimit as ReturnType<typeof vi.fn>).mockReturnValue(true);
  (issueEmailVerificationToken as ReturnType<typeof vi.fn>).mockResolvedValue("raw-token-abc");
  dbMock.user.findFirst.mockResolvedValue(null);
  dbMock.user.count.mockResolvedValue(3);
  dbMock.user.create.mockResolvedValue({
    id: "u1",
    email: validBody.email,
    username: validBody.username,
    role: "VISITOR",
    createdAt: new Date(),
  });
});

describe("POST /api/auth/register", () => {
  it("applique le rate limit par IP (429)", async () => {
    (checkRateLimit as ReturnType<typeof vi.fn>).mockReturnValue(false);
    const res = await POST(makeRequest("http://localhost/api/auth/register", validBody));
    expect(res.status).toBe(429);
  });

  it("refuse un email ou pseudo déjà utilisé", async () => {
    dbMock.user.findFirst.mockResolvedValue({ id: "existing" });
    const res = await POST(makeRequest("http://localhost/api/auth/register", validBody));
    expect(res.status).toBe(400);
    expect(dbMock.user.create).not.toHaveBeenCalled();
  });

  it("crée le compte puis émet et envoie un token de vérification", async () => {
    const res = await POST(makeRequest("http://localhost/api/auth/register", validBody));

    expect(res.status).toBe(201);
    expect(dbMock.user.create).toHaveBeenCalled();
    expect(issueEmailVerificationToken).toHaveBeenCalledWith("u1");
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      validBody.email,
      expect.stringContaining("/auth/verify-email/confirm?token=raw-token-abc"),
    );
  });

  it("le tout premier compte de la plateforme devient ADMIN", async () => {
    dbMock.user.count.mockResolvedValue(0);
    await POST(makeRequest("http://localhost/api/auth/register", validBody));
    expect(dbMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ role: "ADMIN" }) }),
    );
  });

  it("les comptes suivants gardent le rôle par défaut", async () => {
    await POST(makeRequest("http://localhost/api/auth/register", validBody));
    const { data } = dbMock.user.create.mock.calls[0][0];
    expect(data.role).toBeUndefined();
  });

  it("sans profil joueur, ne crée ni joueur ni demande", async () => {
    await POST(makeRequest("http://localhost/api/auth/register", validBody));
    expect(dbMock.player.create).not.toHaveBeenCalled();
    expect(dbMock.playerClaim.create).not.toHaveBeenCalled();
  });

  it("mode claim : crée une demande en attente pour un joueur libre", async () => {
    dbMock.player.findUnique.mockResolvedValue({ userId: null });
    const res = await POST(makeRequest("http://localhost/api/auth/register", {
      ...validBody, player: { mode: "claim", playerId: "p1", message: "c'est moi" },
    }));
    expect(res.status).toBe(201);
    expect(dbMock.playerClaim.create).toHaveBeenCalledWith({
      data: { userId: "u1", playerId: "p1", message: "c'est moi" },
    });
    expect(dbMock.player.create).not.toHaveBeenCalled();
  });

  it("mode claim : refuse un joueur déjà rattaché à un compte", async () => {
    dbMock.player.findUnique.mockResolvedValue({ userId: "autre" });
    const res = await POST(makeRequest("http://localhost/api/auth/register", {
      ...validBody, player: { mode: "claim", playerId: "p1" },
    }));
    expect(res.status).toBe(400);
    expect(dbMock.user.create).not.toHaveBeenCalled();
  });

  it("mode claim : refuse un joueur inexistant", async () => {
    dbMock.player.findUnique.mockResolvedValue(null);
    const res = await POST(makeRequest("http://localhost/api/auth/register", {
      ...validBody, player: { mode: "claim", playerId: "nope" },
    }));
    expect(res.status).toBe(400);
  });

  it("mode new : crée le joueur avec le username comme pseudo", async () => {
    dbMock.player.findFirst.mockResolvedValue(null);
    const res = await POST(makeRequest("http://localhost/api/auth/register", {
      ...validBody, player: { mode: "new", city: "Kara" },
    }));
    expect(res.status).toBe(201);
    expect(dbMock.player.create).toHaveBeenCalledWith({
      data: { pseudo: validBody.username, userId: "u1", city: "Kara" },
    });
  });

  it("mode new : refuse un pseudo déjà porté par un joueur (ou alias)", async () => {
    dbMock.player.findFirst.mockResolvedValue({ id: "p1" });
    const res = await POST(makeRequest("http://localhost/api/auth/register", {
      ...validBody, player: { mode: "new" },
    }));
    expect(res.status).toBe(400);
    expect(dbMock.user.create).not.toHaveBeenCalled();
  });

  it("l'inscription réussit même si l'envoi de l'email échoue", async () => {
    (sendVerificationEmail as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Resend indisponible"));

    const res = await POST(makeRequest("http://localhost/api/auth/register", validBody));
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.id).toBe("u1");
  });
});
