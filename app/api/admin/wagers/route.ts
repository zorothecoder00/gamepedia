import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, unauthorized, forbidden, handleApiError } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { computePayout } from "@/lib/wagers";

const PAYOUT_METHODS = {
  where: { isActive: true },
  orderBy: { isDefault: "desc" as const },
  select: { id: true, type: true, label: true, details: true, isDefault: true },
};

// GET /api/admin/wagers — tout ce qui attend une action de l'administration
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");

    const [deposits, payouts, openDisputes] = await Promise.all([
      db.wagerDeposit.findMany({
        where: {
          OR: [{ status: "REFUND_DUE" }, { status: "PENDING", wager: { status: "AWAITING_DEPOSITS" } }],
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true, playerId: true, amount: true, methodType: true, reference: true, proofUrl: true,
          status: true, confirmedAt: true, createdAt: true,
          player: { select: { pseudo: true, payoutMethods: PAYOUT_METHODS } },
          wager: { select: { id: true, title: true, currency: true } },
        },
      }),
      db.wager.findMany({
        where: { status: "AWAITING_PAYOUT" },
        orderBy: { updatedAt: "asc" },
        select: {
          id: true, title: true, currency: true, stakeAmount: true, commissionRate: true,
          winner: { select: { pseudo: true, payoutMethods: PAYOUT_METHODS } },
        },
      }),
      db.wagerDispute.count({ where: { status: "OPEN" } }),
    ]);

    return ok({
      deposits: deposits.filter((d) => d.status === "PENDING"),
      refunds: deposits.filter((d) => d.status === "REFUND_DUE"),
      payouts: payouts.map(({ stakeAmount, commissionRate, ...w }) => ({
        ...w, amount: computePayout(stakeAmount, commissionRate).payout,
      })),
      openDisputes,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
