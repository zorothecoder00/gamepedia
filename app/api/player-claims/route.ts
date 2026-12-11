import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  ok,
  created,
  badRequest,
  unauthorized,
  tooManyRequests,
  handleApiError,
} from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import { parseBody, playerClaimCreateSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

// GET /api/player-claims — mes demandes de rattachement (la plus récente d'abord)
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();

    const claims = await db.playerClaim.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true, status: true, message: true, reviewNote: true, reviewedAt: true, createdAt: true,
        player: { select: { pseudo: true } },
      },
    });
    return ok(claims);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/player-claims — revendiquer un joueur existant (validé par un admin)
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();

    if (!checkRateLimit(`player-claim:${user.id}`, 5, 60_000)) {
      return tooManyRequests();
    }

    const { playerId, message } = await parseBody(request, playerClaimCreateSchema);

    const [ownPlayer, pending, target] = await Promise.all([
      db.player.findUnique({ where: { userId: user.id }, select: { id: true } }),
      db.playerClaim.findFirst({ where: { userId: user.id, status: "PENDING" }, select: { id: true } }),
      db.player.findUnique({ where: { id: playerId }, select: { userId: true } }),
    ]);
    if (ownPlayer) return badRequest("Votre compte est déjà rattaché à un joueur.");
    if (pending) return badRequest("Vous avez déjà une demande en attente.");
    if (!target) return badRequest("Joueur introuvable");
    if (target.userId) return badRequest("Ce joueur est déjà rattaché à un compte");

    const claim = await db.playerClaim.create({
      data: { userId: user.id, playerId, message: message || null },
      select: { id: true, status: true, createdAt: true },
    });
    return created(claim);
  } catch (e) {
    return handleApiError(e);
  }
}
