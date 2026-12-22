import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, notFound, unauthorized, forbidden, handleApiError } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import { isParticipant, moveWager, opponentOf, notifyPlayer } from "@/lib/wagers";

type Params = { params: Promise<{ id: string }> };

// POST /api/wagers/[id]/agree — confirmer les termes du défi
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const playerId = user.player.id;

    const wager = await db.wager.findUnique({ where: { id } });
    if (!wager) return notFound("Défi introuvable");
    if (!isParticipant(wager, playerId)) return forbidden();
    if (wager.status !== "ACCEPTED") {
      return forbidden("Les termes ne peuvent être confirmés qu'après acceptation.");
    }

    // Chacun n'écrit que son propre accord : deux validations simultanées ne s'écrasent pas
    const updated = await db.$transaction(async (tx) => {
      const agreed = await moveWager(
        tx, id, "ACCEPTED",
        wager.challengerId === playerId ? { challengerAgreed: true } : { opponentAgreed: true },
      );
      return agreed.challengerAgreed && agreed.opponentAgreed
        ? moveWager(tx, id, "ACCEPTED", { status: "AWAITING_DEPOSITS" })
        : agreed;
    });

    if (updated.status === "AWAITING_DEPOSITS") {
      const other = opponentOf(wager, playerId);
      if (other) {
        await notifyPlayer(other, {
          title: "Dépôt requis",
          message: "Les termes sont validés. Déposez votre mise pour lancer le défi.",
          link: `/wagers/${id}`,
        });
      }
    }

    return ok(updated);
  } catch (e) {
    return handleApiError(e);
  }
}
