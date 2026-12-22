import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  created,
  notFound,
  unauthorized,
  forbidden,
  handleApiError,
} from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { computePayout, markWagerPlayed, markWagerWon, moveWager, notifyPlayer, WagerError } from "@/lib/wagers";
import { parseBody, wagerPayoutSchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

// POST /api/wagers/[id]/payout — l'admin reverse les gains au vainqueur
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");

    const wager = await db.wager.findUnique({ where: { id } });
    if (!wager) return notFound("Défi introuvable");
    if (wager.status !== "AWAITING_PAYOUT" || !wager.winnerId) {
      return forbidden("Aucun versement en attente pour ce défi.");
    }

    const { methodType, proofUrl, note } = await parseBody(request, wagerPayoutSchema);

    const { commission, payout } = computePayout(
      wager.stakeAmount,
      wager.commissionRate,
    );

    const winnerId = wager.winnerId;

    const result = await db.$transaction(async (tx) => {
      const settled = await moveWager(tx, id, "AWAITING_PAYOUT", { status: "SETTLED", settledAt: new Date() });
      if (settled.winnerId !== winnerId) {
        throw new WagerError("Le vainqueur a changé entre-temps. Rechargez la page.", 409);
      }
      const p = await tx.wagerPayout.create({
        data: {
          wagerId: id,
          recipientId: winnerId,
          amount: payout,
          commission,
          methodType,
          proofUrl: proofUrl ?? null,
          note: note ?? null,
          paidByUserId: user.id,
          paidByName: user.username,
        },
      });
      // Comptés au règlement, donc une seule fois, même après un litige
      await markWagerPlayed(tx, [settled.challengerId, settled.opponentId].filter((p) => p !== null));
      await markWagerWon(tx, winnerId);
      return p;
    });

    await notifyPlayer(winnerId, {
      title: "Gains versés",
      message: `Vos gains (${payout} ${wager.currency}) ont été envoyés.`,
      link: `/wagers/${id}`,
    });

    return created(result);
  } catch (e) {
    return handleApiError(e);
  }
}
