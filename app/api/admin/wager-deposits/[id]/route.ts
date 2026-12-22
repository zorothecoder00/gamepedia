import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, notFound, unauthorized, forbidden, handleApiError } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { isNoMatch, markPaymentDefault, notifyPlayer, WagerError } from "@/lib/wagers";
import { parseBody, depositActionSchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

// POST /api/admin/wager-deposits/[id] — REFUNDED : la mise a été remboursée ;
// REJECTED : le dépôt déclaré n'a jamais été reçu (baisse le score de confiance).
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");
    const { action } = await parseBody(request, depositActionSchema);

    const deposit = await db.wagerDeposit.findUnique({ where: { id }, include: { wager: true } });
    if (!deposit) return notFound("Dépôt introuvable");
    if (action === "REJECTED" && deposit.confirmedAt) {
      throw new WagerError("Ce dépôt a été confirmé comme reçu : il doit être remboursé.", 409);
    }

    await db.$transaction(async (tx) => {
      try {
        await tx.wagerDeposit.update({
          where: {
            id,
            status: { in: action === "REFUNDED" ? ["REFUND_DUE"] : ["PENDING", "REFUND_DUE"] },
            ...(action === "REJECTED" && { confirmedAt: null }),
          },
          data: { status: action, processedByName: user.username, processedAt: new Date() },
        });
      } catch (e) {
        if (isNoMatch(e)) throw new WagerError("Ce dépôt a déjà été traité.", 409);
        throw e;
      }
      if (action === "REJECTED") await markPaymentDefault(tx, deposit.playerId);
    });

    const { title, currency, id: wagerId } = deposit.wager;
    await notifyPlayer(deposit.playerId, action === "REFUNDED"
      ? { title: "Mise remboursée", message: `${deposit.amount} ${currency} vous ont été renvoyés pour « ${title} ».`, link: `/wagers/${wagerId}` }
      : { title: "Dépôt non reçu", message: `Votre dépôt pour « ${title} » n'a pas été reçu. Vérifiez la référence.`, link: `/wagers/${wagerId}` });

    return ok({ id, status: action });
  } catch (e) {
    return handleApiError(e);
  }
}
