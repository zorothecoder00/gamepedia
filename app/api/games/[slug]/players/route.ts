import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { paginated, notFound, serverError, getPagination } from "@/lib/api";
import { getGamePlayers } from "@/lib/game-players";

type Params = { params: Promise<{ slug: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { slug } = await params;
    const { page, limit, skip } = getPagination(request.nextUrl.searchParams);

    const game = await db.game.findUnique({ where: { slug }, select: { id: true } });
    if (!game) return notFound("Jeu introuvable");

    const players = await getGamePlayers(game.id);
    return paginated(players.slice(skip, skip + limit), players.length, page, limit);
  } catch {
    return serverError();
  }
}
