import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, unauthorized, tooManyRequests, handleApiError } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

// GET /api/payment-accounts — comptes où déposer sa mise (joueurs connectés).
// Hors de /api/admin, que proxy.ts réserve au staff.
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user?.player) return unauthorized();
    if (!checkRateLimit(`payment-accounts:${user.id}`, 30, 60_000)) return tooManyRequests();

    return ok(await db.platformPaymentAccount.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, type: true, label: true, details: true, instructions: true },
    }));
  } catch (e) {
    return handleApiError(e);
  }
}
