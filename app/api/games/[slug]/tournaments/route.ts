import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { resolveGameIds } from "@/lib/games";
import { paginated, notFound, serverError, getPagination } from "@/lib/api";

type Params = { params: Promise<{ slug: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { slug } = await params;
    const { page, limit, skip } = getPagination(request.nextUrl.searchParams);
    const status = request.nextUrl.searchParams.get("status") ?? undefined;

    const gameIds = await resolveGameIds(slug);
    if (gameIds.length === 0) return notFound("Jeu introuvable");

    const where = {
      games: { some: { gameId: { in: gameIds } } },
      ...(status && { status: status as never }),
    };

    const [tournaments, total] = await Promise.all([
      db.tournament.findMany({
        where,
        skip,
        take: limit,
        orderBy: { startDate: "desc" },
        select: {
          id: true, name: true, slug: true, tier: true, status: true, startDate: true, endDate: true, prizePool: true,
          games: { where: { gameId: { in: gameIds } }, select: { game: { select: { name: true } } } },
          participants: {
            where: { finalPlacement: 1 },
            select: { player: { select: { pseudo: true } }, team: { select: { name: true } } },
          },
        },
      }),
      db.tournament.count({ where }),
    ]);

    const data = tournaments.map(({ participants, games, ...t }) => ({
      ...t,
      games: games.map((g) => g.game.name),
      winner: participants.map((p) => p.player?.pseudo ?? p.team?.name).filter(Boolean).join(" & ") || null,
    }));

    return paginated(data, total, page, limit);
  } catch {
    return serverError();
  }
}
