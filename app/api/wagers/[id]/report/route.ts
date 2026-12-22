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
import { getAuthUser } from "@/lib/auth";
import {
  isParticipant,
  resolveReports,
  moveWager,
  notifyPlayer,
  notifyStaff,
  REPORTABLE_STATUSES,
  WagerError,
} from "@/lib/wagers";
import { parseBody, wagerReportSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

// POST /api/wagers/[id]/report — déclarer le résultat du match
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    const playerId = user.player.id;

    if (!checkRateLimit(`wager-report:${playerId}`, 20, 60_000)) {
      return tooManyRequests();
    }

    const wager = await db.wager.findUnique({
      where: { id },
      include: { reports: true },
    });
    if (!wager) return notFound("Défi introuvable");
    if (!isParticipant(wager, playerId)) return forbidden();
    // RESULT_REPORTED est inclus : un joueur peut corriger sa déclaration
    // tant que l'adversaire n'a pas déclaré la sienne.
    if (!REPORTABLE_STATUSES.includes(wager.status)) {
      throw new WagerError("Le résultat ne peut pas être déclaré à ce stade.", 409);
    }

    const { claimedWinnerId, proofUrl, note } = await parseBody(request, wagerReportSchema);
    if (![wager.challengerId, wager.opponentId].includes(claimedWinnerId)) {
      return badRequest("claimedWinnerId doit être l'un des deux participants.");
    }

    const participants = [wager.challengerId, wager.opponentId].filter((p) => p !== null);

    const { nextStatus, winnerId } = await db.$transaction(async (tx) => {
      // Verrouille le défi : deux déclarations simultanées sont traitées l'une après l'autre
      await moveWager(tx, id, REPORTABLE_STATUSES, { status: "RESULT_REPORTED" });

      const declaration = { claimedWinnerId, proofUrl: proofUrl ?? null, note: note ?? null };
      await tx.wagerReport.upsert({
        where: { wagerId_reporterId: { wagerId: id, reporterId: playerId } },
        create: { wagerId: id, reporterId: playerId, ...declaration },
        update: declaration,
      });

      const resolution = resolveReports(await tx.wagerReport.findMany({ where: { wagerId: id } }));
      if (!resolution.complete) return { nextStatus: "RESULT_REPORTED", winnerId: null };

      if (resolution.agree && resolution.winnerId) {
        // Accord : on désigne le vainqueur et on attend le versement admin
        await moveWager(tx, id, "RESULT_REPORTED", { status: "AWAITING_PAYOUT", winnerId: resolution.winnerId });
        return { nextStatus: "AWAITING_PAYOUT", winnerId: resolution.winnerId };
      }

      // Désaccord : litige automatique
      await moveWager(tx, id, "RESULT_REPORTED", { status: "DISPUTED" });
      await tx.wagerDispute.upsert({
        where: { wagerId: id },
        create: { wagerId: id, openedById: playerId, reason: "Déclarations de résultat contradictoires." },
        update: {},
      });
      return { nextStatus: "DISPUTED", winnerId: null };
    });

    // Notifications hors transaction
    const other = participants.find((p) => p !== playerId);
    if (nextStatus === "AWAITING_PAYOUT" && winnerId) {
      await notifyStaff({
        title: "Gains à verser",
        message: `Le défi « ${wager.title} » est terminé.`,
        link: "/admin/wagers",
      });
      await notifyPlayer(winnerId, {
        title: "Vous avez gagné le défi !",
        message: "Le versement de vos gains est en cours de traitement.",
        link: `/wagers/${id}`,
      });
    } else if (nextStatus === "DISPUTED") {
      await notifyStaff({
        title: "Litige à trancher",
        message: `Résultats contradictoires sur « ${wager.title} ».`,
        link: "/admin/disputes",
      });
      if (other) {
        await notifyPlayer(other, {
          title: "Litige ouvert",
          message: "Vos déclarations se contredisent : l'administration va trancher.",
          link: `/wagers/${id}`,
        });
      }
    } else {
      if (other) {
        await notifyPlayer(other, {
          title: "Résultat à confirmer",
          message: "Votre adversaire a déclaré le résultat. Déclarez le vôtre.",
          link: `/wagers/${id}`,
        });
      }
    }

    return ok({ id, status: nextStatus });
  } catch (e) {
    return handleApiError(e);
  }
}
