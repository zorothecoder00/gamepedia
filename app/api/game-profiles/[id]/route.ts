import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { noContent, notFound, unauthorized, handleApiError } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";

type Params = { params: Promise<{ id: string }> };

// DELETE /api/game-profiles/[id] — retirer un de mes profils de jeu
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const { count } = await db.playerGameProfile.deleteMany({ where: { id, playerId: user.player.id } });
    return count === 0 ? notFound("Profil de jeu introuvable") : noContent();
  } catch (e) {
    return handleApiError(e);
  }
}
