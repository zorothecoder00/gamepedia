import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import {
  ok,
  created,
  unauthorized,
  forbidden,
  tooManyRequests,
  handleApiError,
} from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { parseBody, paymentAccountCreateSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

// GET /api/admin/payment-accounts — tous les comptes de dépôt (les joueurs passent par /api/payment-accounts)
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();

    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");

    if (!checkRateLimit(`payment-accounts-list:${user.id}`, 30, 60_000)) {
      return tooManyRequests();
    }

    const accounts = await db.platformPaymentAccount.findMany({
      orderBy: { createdAt: "asc" },
    });
    return ok(accounts);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/admin/payment-accounts — créer un compte de dépôt (admin)
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");

    if (!checkRateLimit(`payment-accounts-create:${user.id}`, 30, 60_000)) {
      return tooManyRequests();
    }

    const { type, label, details, instructions } = await parseBody(request, paymentAccountCreateSchema);

    const account = await db.platformPaymentAccount.create({
      data: {
        type,
        label,
        details,
        instructions: instructions ?? null,
      },
    });
    return created(account);
  } catch (e) {
    return handleApiError(e);
  }
}
