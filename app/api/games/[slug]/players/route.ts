import { NextRequest } from "next/server";
import { paginated, notFound, serverError, getPagination } from "@/lib/api";
import { getGamePlayers } from "@/lib/game-players";
import { resolveGameIds } from "@/lib/games";

type Params = { params: Promise<{ slug: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { slug } = await params;
    const { page, limit, skip } = getPagination(request.nextUrl.searchParams);

    const gameIds = await resolveGameIds(slug);
    if (gameIds.length === 0) return notFound("Jeu introuvable");

    const players = await getGamePlayers(gameIds);
    return paginated(players.slice(skip, skip + limit), players.length, page, limit);
  } catch {
    return serverError();
  }
}
