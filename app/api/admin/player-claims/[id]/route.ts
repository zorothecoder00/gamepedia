import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  ok,
  badRequest,
  notFound,
  unauthorized,
  forbidden,
  handleApiError,
} from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { parseBody, playerClaimReviewSchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

// POST /api/admin/player-claims/[id] — { action: "approve" | "reject", note? }
// Approuver rattache le compte au joueur (Player.userId) et le marque vérifié ;
// les autres demandes en attente sur ce joueur sont alors refusées.
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const actor = await getAuthUser(request);
    if (!actor) return unauthorized();
    if (!isStaff(actor.role)) return forbidden("Réservé à l'administration.");

    const { action, note } = await parseBody(request, playerClaimReviewSchema);

    const claim = await db.playerClaim.findUnique({
      where: { id },
      include: {
        player: { select: { id: true, pseudo: true, userId: true } },
        user: { select: { id: true, username: true, player: { select: { id: true } } } },
      },
    });
    if (!claim) return notFound("Demande introuvable");
    if (claim.status !== "PENDING") return badRequest("Cette demande a déjà été traitée.");

    const reviewed = { reviewedById: actor.id, reviewedAt: new Date(), reviewNote: note || null };
    const { player, user } = claim;

    if (action === "reject") {
      await db.$transaction([
        db.playerClaim.update({ where: { id }, data: { status: "REJECTED", ...reviewed } }),
        db.notification.create({
          data: {
            userId: user.id,
            type: "WARNING",
            title: `Demande refusée pour le joueur ${player.pseudo}`,
            message: note || "Contactez l'administration si vous pensez qu'il s'agit d'une erreur.",
          },
        }),
        db.auditLog.create({
          data: {
            actorId: actor.id,
            actorName: actor.username,
            action: "UPDATE",
            entityType: "PLAYER",
            entityId: player.id,
            entityName: player.pseudo,
            meta: { kind: "player_claim_rejected", claimId: id, userId: user.id, note },
          },
        }),
      ]);
      return ok({ id, status: "REJECTED" });
    }

    if (player.userId) return badRequest("Ce joueur est déjà rattaché à un compte.");
    if (user.player) return badRequest("Ce compte est déjà rattaché à un autre joueur.");

    const others = await db.playerClaim.findMany({
      where: { status: "PENDING", id: { not: id }, OR: [{ playerId: player.id }, { userId: user.id }] },
      select: { id: true, userId: true, playerId: true },
    });

    await db.$transaction(async (tx) => {
      // Garde contre une approbation concurrente
      const linked = await tx.player.updateMany({
        where: { id: player.id, userId: null },
        data: { userId: user.id, isVerified: true },
      });
      if (linked.count === 0) throw new ClaimConflictError();

      await tx.playerClaim.update({ where: { id }, data: { status: "APPROVED", ...reviewed } });
      if (others.length > 0) {
        await tx.playerClaim.updateMany({
          where: { id: { in: others.map((o) => o.id) } },
          data: {
            status: "REJECTED",
            ...reviewed,
            reviewNote: `Joueur ${player.pseudo} attribué à un autre compte.`,
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: user.id,
          type: "SUCCESS",
          title: `Vous êtes maintenant rattaché au joueur ${player.pseudo}`,
          message: "Votre palmarès et vos résultats sont désormais liés à votre compte.",
          link: `/players/${encodeURIComponent(player.pseudo)}`,
        },
      });
      // Seuls les autres demandeurs du même joueur sont prévenus ; les autres
      // demandes du même compte sont simplement closes.
      const losers = others.filter((o) => o.playerId === player.id && o.userId !== user.id);
      if (losers.length > 0) {
        await tx.notification.createMany({
          data: losers.map((o) => ({
            userId: o.userId,
            type: "WARNING" as const,
            title: `Demande refusée pour le joueur ${player.pseudo}`,
            message: "Ce joueur a été attribué à un autre compte. Contactez l'administration en cas d'erreur.",
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorName: actor.username,
          action: "VERIFY",
          entityType: "PLAYER",
          entityId: player.id,
          entityName: player.pseudo,
          meta: { kind: "player_claim_approved", claimId: id, userId: user.id, username: user.username, note },
        },
      });
    });

    return ok({ id, status: "APPROVED" });
  } catch (e) {
    if (e instanceof ClaimConflictError) return badRequest("Ce joueur vient d'être rattaché à un autre compte.");
    return handleApiError(e);
  }
}

class ClaimConflictError extends Error {}
