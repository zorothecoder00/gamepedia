import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  created,
  notFound,
  unauthorized,
  forbidden,
  tooManyRequests,
  handleApiError,
} from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import {
  DISPUTABLE_STATUSES, isParticipant, assertTransition, moveWager, notifyPlayer, notifyStaff, opponentOf, WagerError,
} from "@/lib/wagers";
import { parseBody, wagerDisputeSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

// POST /api/wagers/[id]/dispute — ouvrir un litige
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const playerId = user.player.id;

    if (!checkRateLimit(`wager-dispute:${playerId}`, 20, 60_000)) {
      return tooManyRequests();
    }

    const wager = await db.wager.findUnique({ where: { id }, include: { dispute: true } });
    if (!wager) return notFound("Défi introuvable");
    if (!isParticipant(wager, playerId)) return forbidden();
    assertTransition(wager.status, "DISPUTED");
    if (wager.dispute?.status === "RESOLVED") {
      throw new WagerError("Ce litige a déjà été tranché par l'administration.", 409);
    }

    const { reason } = await parseBody(request, wagerDisputeSchema);

    const dispute = await db.$transaction(async (tx) => {
      await moveWager(tx, id, DISPUTABLE_STATUSES, { status: "DISPUTED", winnerId: null });
      return tx.wagerDispute.upsert({
        where: { wagerId: id },
        create: { wagerId: id, openedById: playerId, reason },
        update: { reason, status: "OPEN" },
      });
    });

    await notifyStaff({
      title: "Litige à trancher",
      message: `${user.player.pseudo} conteste le défi « ${wager.title} ».`,
      link: "/admin/disputes",
    });
    const other = opponentOf(wager, playerId);
    if (other) {
      await notifyPlayer(other, {
        title: "Litige ouvert",
        message: `${user.player.pseudo} a ouvert un litige sur « ${wager.title} ».`,
        link: `/wagers/${id}`,
      });
    }

    return created(dispute);
  } catch (e) {
    return handleApiError(e);
  }
}
