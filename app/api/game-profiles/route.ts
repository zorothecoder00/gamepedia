import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, created, notFound, unauthorized, handleApiError } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import { getSeriesGame } from "@/lib/games";
import { parseBody, gameProfileCreateSchema } from "@/lib/validation";

const SELECT = { id: true, inGameName: true, game: { select: { name: true, slug: true } } };

// GET /api/game-profiles — mes profils de jeu
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    return ok(await db.playerGameProfile.findMany({
      where: { playerId: user.player.id },
      orderBy: { createdAt: "asc" },
      select: SELECT,
    }));
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/game-profiles — déclarer un jeu auquel je joue. Pour une série
// (ea-fc), le profil est rattaché à l'opus le plus récent et vaut pour tous.
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const { gameSlug, inGameName } = await parseBody(request, gameProfileCreateSchema);

    const slug = (await getSeriesGame(gameSlug))?.opuses[0].slug ?? gameSlug;
    const game = await db.game.findFirst({ where: { slug, isActive: true }, select: { id: true } });
    if (!game) return notFound("Jeu introuvable");

    const key = { playerId: user.player.id, gameId: game.id };
    return created(await db.playerGameProfile.upsert({
      where: { playerId_gameId: key },
      create: { ...key, inGameName: inGameName || null },
      update: { inGameName: inGameName || null },
      select: SELECT,
    }));
  } catch (e) {
    return handleApiError(e);
  }
}
