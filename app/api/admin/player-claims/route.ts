import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { paginated, unauthorized, forbidden, getPagination, handleApiError } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";

const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
type Status = (typeof STATUSES)[number];

// GET /api/admin/player-claims?status=PENDING — demandes de rattachement compte ↔ joueur
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");

    const sp = request.nextUrl.searchParams;
    const { page, limit, skip } = getPagination(sp);
    const raw = sp.get("status") ?? "PENDING";
    const status: Status = (STATUSES as readonly string[]).includes(raw) ? (raw as Status) : "PENDING";

    const where = { status };
    const [claims, total] = await Promise.all([
      db.playerClaim.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" },
        include: {
          user: { select: { id: true, username: true, email: true, emailVerifiedAt: true, createdAt: true } },
          player: {
            select: {
              id: true, pseudo: true, name: true, userId: true,
              aliases: { select: { pseudo: true } },
              _count: { select: { soloTournamentEntries: true, claims: { where: { status: "PENDING" } } } },
            },
          },
          reviewedBy: { select: { username: true } },
        },
      }),
      db.playerClaim.count({ where }),
    ]);

    return paginated(claims, total, page, limit);
  } catch (e) {
    return handleApiError(e);
  }
}
