import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, tooManyRequests, handleApiError } from "@/lib/api";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// GET /api/player-claims/candidates?q=… — joueurs sans compte rattaché dont le
// pseudo, un alias ou le nom correspond (autocomplétion de l'inscription).
export async function GET(request: NextRequest) {
  try {
    if (!checkRateLimit(`claim-candidates:${getClientIp(request)}`, 60, 60_000)) {
      return tooManyRequests();
    }

    const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
    if (q.length < 2) return ok([]);

    const contains = { contains: q, mode: "insensitive" as const };
    const players = await db.player.findMany({
      where: {
        userId: null,
        isActive: true,
        OR: [
          { pseudo: contains },
          { name: contains },
          { aliases: { some: { pseudo: contains } } },
        ],
      },
      take: 8,
      orderBy: { pseudo: "asc" },
      select: {
        id: true,
        pseudo: true,
        name: true,
        aliases: { select: { pseudo: true } },
        _count: { select: { claims: { where: { status: "PENDING" } } } },
      },
    });

    return ok(
      players.map(({ _count, ...p }) => ({ ...p, hasPendingClaim: _count.claims > 0 })),
    );
  } catch (e) {
    return handleApiError(e);
  }
}
