import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { notFound, ok, handleApiError } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { expireWagers, getWagerWithRelations, isParticipant } from "@/lib/wagers";

type Params = { params: Promise<{ id: string }> };

// GET /api/wagers/[id] — détail d'un défi
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    await expireWagers();
    const wager = await getWagerWithRelations(id);
    if (!wager) return notFound("Défi introuvable");

    const user = await getAuthUser(request);
    const staff = !!user && isStaff(user.role);
    const participant = !!user?.player && isParticipant(wager, user.player.id);

    if (!staff && !participant) {
      // Un défi privé n'existe pas pour les autres ; d'un défi public, ils ne
      // voient ni les paiements, ni les déclarations, ni le litige.
      if (wager.visibility === "PRIVATE") return notFound("Défi introuvable");
      return ok({ ...wager, deposits: [], reports: [], dispute: null, payout: null });
    }

    // Où envoyer les gains : pour le staff seulement, au moment de payer
    const winnerPayoutMethods =
      staff && wager.status === "AWAITING_PAYOUT" && wager.winnerId
        ? await db.playerPayoutMethod.findMany({
            where: { playerId: wager.winnerId, isActive: true },
            orderBy: { isDefault: "desc" },
            select: { id: true, type: true, label: true, details: true, isDefault: true },
          })
        : [];

    return ok({ ...wager, winnerPayoutMethods });
  } catch (e) {
    return handleApiError(e);
  }
}
