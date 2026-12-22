import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  paginated,
  created,
  badRequest,
  unauthorized,
  forbidden,
  getPagination,
  tooManyRequests,
  handleApiError,
} from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import {
  assertCanWager,
  assertValidStake,
  assertSameGameEligibility,
  expireWagers,
  hasGameProfile,
  notifyPlayer,
  WagerError,
  DEFAULT_COMMISSION_RATE,
} from "@/lib/wagers";
import { resolveGameIds } from "@/lib/games";
import { parseBody, wagerCreateSchema, wagerStatusQuerySchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// GET /api/wagers — lobby des défis (filtres : game, status, mine)
export async function GET(request: NextRequest) {
  try {
    if (!checkRateLimit(`wagers-list:${getClientIp(request)}`, 60, 60_000)) {
      return tooManyRequests();
    }

    const sp = request.nextUrl.searchParams;
    const { page, limit, skip } = getPagination(sp);
    const game = sp.get("game") ?? undefined; // slug
    const rawStatus = sp.get("status") ?? undefined;
    const mine = sp.get("mine") === "true";

    const statusResult = rawStatus ? wagerStatusQuerySchema.safeParse(rawStatus) : undefined;
    if (rawStatus && !statusResult?.success) {
      return badRequest("status invalide");
    }
    const status = statusResult?.data;

    let playerId: string | undefined;
    if (mine) {
      const user = await getAuthUser(request);
      playerId = user?.player?.id;
      if (!playerId) return unauthorized();
    }

    await expireWagers();

    const gameIds = game ? await resolveGameIds(game) : null;
    const where = {
      ...(status && { status }),
      ...(gameIds && { gameId: { in: gameIds } }),
      ...(playerId
        ? { OR: [{ challengerId: playerId }, { opponentId: playerId }] }
        : { visibility: "PUBLIC" as const, status: "OPEN" as const }),
    };

    const [wagers, total] = await Promise.all([
      db.wager.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          game: { select: { name: true, slug: true, logo: true } },
          challenger: { select: { pseudo: true, avatar: true, trustScore: true } },
          opponent: { select: { pseudo: true, avatar: true } },
        },
      }),
      db.wager.count({ where }),
    ]);

    return paginated(wagers, total, page, limit);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/wagers — créer un défi
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const challenger = user.player;

    if (!checkRateLimit(`wager-create:${challenger.id}`, 20, 60_000)) {
      return tooManyRequests();
    }

    const {
      gameId,
      opponentId,
      stakeAmount,
      title,
      terms,
      visibility,
      acceptDeadline,
      playByDate,
    } = await parseBody(request, wagerCreateSchema);

    await assertCanWager(challenger);
    assertValidStake(stakeAmount);

    // Le créateur doit avoir un profil sur ce jeu
    if (!(await hasGameProfile(challenger.id, gameId))) {
      return forbidden("Vous n'avez pas de profil sur ce jeu.");
    }

    // Défi direct : on vérifie l'éligibilité de l'adversaire dès maintenant
    if (opponentId) {
      await assertSameGameEligibility(challenger.id, opponentId, gameId);
      const opponent = await db.player.findUnique({ where: { id: opponentId }, select: { userId: true, isActive: true } });
      if (!opponent?.userId || !opponent.isActive) {
        throw new WagerError("Ce joueur n'a pas de compte actif sur GamePedia : il ne pourrait pas accepter.");
      }
    }

    if (acceptDeadline && new Date(acceptDeadline) <= new Date()) {
      throw new WagerError("La date limite doit être dans le futur.");
    }

    const wager = await db.wager.create({
      data: {
        gameId,
        challengerId: challenger.id,
        opponentId: opponentId ?? null,
        stakeAmount,
        title,
        terms: terms ?? null,
        visibility: visibility ?? (opponentId ? "PRIVATE" : "PUBLIC"),
        commissionRate: DEFAULT_COMMISSION_RATE,
        acceptDeadline: acceptDeadline ? new Date(acceptDeadline) : null,
        playByDate: playByDate ? new Date(playByDate) : null,
      },
    });

    if (opponentId) {
      await notifyPlayer(opponentId, {
        title: "On vous défie !",
        message: `${challenger.pseudo} vous lance un défi : « ${title} ».`,
        link: `/wagers/${wager.id}`,
      });
    }

    return created(wager);
  } catch (e) {
    return handleApiError(e);
  }
}
