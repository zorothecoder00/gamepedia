import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, created, unauthorized, forbidden, handleApiError, serverError } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { withPlayerCounts } from "@/lib/game-players";
import { getCatalog } from "@/lib/games";
import { parseBody, gameCreateSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    // ?grouped=true → une seule entrée par série (EA FC / FIFA), pour les pages générales
    if (request.nextUrl.searchParams.get("grouped") === "true") return ok(await getCatalog());

    // ?all=true → inclut les jeux désactivés (usage admin)
    const all = request.nextUrl.searchParams.get("all") === "true";
    const games = await db.game.findMany({
      where: all ? {} : { isActive: true },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { tournamentGames: true } },
      },
    });
    return ok(await withPlayerCounts(games));
  } catch {
    return serverError();
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await getAuthUser(request);
    if (!actor) return unauthorized();
    if (!isStaff(actor.role)) return forbidden("Réservé à l'administration.");

    const body = await parseBody(request, gameCreateSchema);
    const game = await db.game.create({ data: body });
    return created(game);
  } catch (e) {
    return handleApiError(e);
  }
}
