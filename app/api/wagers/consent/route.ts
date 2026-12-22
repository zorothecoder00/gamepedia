import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, unauthorized, forbidden, handleApiError } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import { parseBody, wagerConsentSchema } from "@/lib/validation";

// POST /api/wagers/consent — accepter les conditions des paris et se déclarer majeur
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    await parseBody(request, wagerConsentSchema);

    const { birthDate } = user.player;
    if (birthDate) {
      const majority = new Date(birthDate);
      majority.setFullYear(majority.getFullYear() + 18);
      if (majority > new Date()) return forbidden("Les paris sont réservés aux joueurs majeurs (18+).");
    }

    await db.player.update({
      where: { id: user.player.id },
      data: { acceptedWagerCgu: true, isAdult: true },
    });
    return ok({ acceptedWagerCgu: true, isAdult: true });
  } catch (e) {
    return handleApiError(e);
  }
}
