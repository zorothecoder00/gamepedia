import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, notFound, unauthorized, forbidden, handleApiError } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import {
  CANCELLABLE_STATUSES, isParticipant, markRefundsDue, moveWager, opponentOf, WagerError, notifyPlayer, notifyStaff,
} from "@/lib/wagers";

type Params = { params: Promise<{ id: string }> };

// POST /api/wagers/[id]/cancel — annuler un défi (avant le match)
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const playerId = user.player.id;

    const wager = await db.wager.findUnique({ where: { id } });
    if (!wager) return notFound("Défi introuvable");
    if (!isParticipant(wager, playerId)) return forbidden();

    if (!CANCELLABLE_STATUSES.includes(wager.status)) {
      throw new WagerError("Ce défi ne peut plus être annulé. En cas de problème, ouvrez un litige.", 409);
    }

    const refundsDue = await db.$transaction(async (tx) => {
      await moveWager(tx, id, CANCELLABLE_STATUSES, { status: "CANCELLED" });
      return markRefundsDue(tx, id);
    });
    if (refundsDue > 0) {
      await notifyStaff({
        title: "Mise à rembourser",
        message: `Le défi « ${wager.title} » a été annulé : ${refundsDue} dépôt(s) à traiter.`,
        link: "/admin/wagers",
      });
    }

    const other = opponentOf(wager, playerId);
    if (other) {
      await notifyPlayer(other, {
        title: "Défi annulé",
        message: `Le défi « ${wager.title} » a été annulé.`,
        link: `/wagers/${id}`,
      });
    }

    return ok({ id, status: "CANCELLED" });
  } catch (e) {
    return handleApiError(e);
  }
}
