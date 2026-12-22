import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, unauthorized, forbidden, handleApiError } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { parseBody, paymentAccountUpdateSchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

// PATCH /api/admin/payment-accounts/[id] — activer / désactiver un compte de dépôt
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    if (!isStaff(user.role)) return forbidden("Réservé à l'administration.");
    const { isActive } = await parseBody(request, paymentAccountUpdateSchema);
    return ok(await db.platformPaymentAccount.update({ where: { id }, data: { isActive } }));
  } catch (e) {
    return handleApiError(e);
  }
}
