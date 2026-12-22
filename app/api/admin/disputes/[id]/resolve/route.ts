import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  ok,
  badRequest,
  notFound,
  unauthorized,
  forbidden,
  tooManyRequests,
  handleApiError,
} from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import {
  isParticipant,
  isNoMatch,
  markRefundsDue,
  moveWager,
  notifyPlayer,
  notifyStaff,
  WagerError,
} from "@/lib/wagers";
import { parseBody, disputeResolveSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

// POST /api/admin/disputes/[id]/resolve — trancher un litige (modération)
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");

    if (!checkRateLimit(`dispute-resolve:${user.id}`, 30, 60_000)) {
      return tooManyRequests();
    }

    const { resolvedWinnerId, resolution } = await parseBody(request, disputeResolveSchema);

    const dispute = await db.wagerDispute.findUnique({
      where: { id },
      include: { wager: true },
    });
    if (!dispute) return notFound("Litige introuvable");
    if (dispute.status !== "OPEN") {
      return forbidden("Ce litige est déjà résolu.");
    }

    const wager = dispute.wager;
    if (resolvedWinnerId && !isParticipant(wager, resolvedWinnerId)) {
      return badRequest("Le vainqueur doit être un participant du défi.");
    }

    const wagerStatus = resolvedWinnerId ? "AWAITING_PAYOUT" : "CANCELLED";
    await db.$transaction(async (tx) => {
      await moveWager(tx, wager.id, "DISPUTED", { status: wagerStatus, winnerId: resolvedWinnerId });
      if (!resolvedWinnerId) await markRefundsDue(tx, wager.id);
      try {
        await tx.wagerDispute.update({
          where: { id, status: "OPEN" },
          data: {
            status: "RESOLVED",
            resolvedByUserId: user.id,
            resolvedByName: user.username,
            resolvedWinnerId,
            resolution,
            resolvedAt: new Date(),
          },
        });
      } catch (e) {
        if (isNoMatch(e)) throw new WagerError("Ce litige est déjà résolu.", 409);
        throw e;
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorName: user.username,
          action: "UPDATE",
          entityType: "MATCH",
          entityId: wager.id,
          entityName: wager.title,
          meta: { kind: "wager_dispute_resolved", resolvedWinnerId, resolution },
        },
      });
    });

    const link = `/wagers/${wager.id}`;
    for (const playerId of [wager.challengerId, wager.opponentId]) {
      if (!playerId) continue;
      await notifyPlayer(playerId, !resolvedWinnerId
        ? { title: "Litige tranché : défi annulé", message: "Votre mise va vous être remboursée.", link }
        : playerId === resolvedWinnerId
          ? { title: "Litige tranché en votre faveur", message: "Le versement de vos gains est en cours de traitement.", link }
          : { title: "Litige tranché", message: "L'administration a donné raison à votre adversaire. Consultez la décision.", link });
    }
    await notifyStaff({
      title: resolvedWinnerId ? "Gains à verser" : "Mises à rembourser",
      message: `Le litige sur « ${wager.title} » est tranché.`,
      link: "/admin/wagers",
    });

    return ok({ id, status: "RESOLVED", wagerStatus });
  } catch (e) {
    return handleApiError(e);
  }
}
