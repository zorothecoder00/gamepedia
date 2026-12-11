import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { created, badRequest, tooManyRequests, handleApiError } from "@/lib/api";
import { hashPassword } from "@/lib/auth";
import { parseBody, registerSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { issueEmailVerificationToken } from "@/lib/email-verification";
import { sendVerificationEmail } from "@/lib/mailer";

export async function POST(request: NextRequest) {
  try {
    if (!checkRateLimit(`register:${getClientIp(request)}`, 5, 60_000)) {
      return tooManyRequests();
    }

    const { email, username, password, player } = await parseBody(request, registerSchema);

    const existing = await db.user.findFirst({
      where: { OR: [{ email }, { username }] },
    });
    if (existing) {
      return badRequest("Email ou pseudo déjà utilisé");
    }

    if (player?.mode === "claim") {
      const target = await db.player.findUnique({
        where: { id: player.playerId },
        select: { userId: true },
      });
      if (!target) return badRequest("Joueur introuvable");
      if (target.userId) return badRequest("Ce joueur est déjà rattaché à un compte");
    }

    if (player?.mode === "new") {
      // Le pseudo ne doit pas déjà désigner un joueur (pseudo principal ou alias)
      const taken = await db.player.findFirst({
        where: {
          OR: [
            { pseudo: { equals: username, mode: "insensitive" } },
            { aliases: { some: { pseudo: { equals: username, mode: "insensitive" } } } },
          ],
        },
        select: { id: true },
      });
      if (taken) {
        return badRequest("Ce pseudo appartient déjà à un joueur : revendiquez-le plutôt que d'en créer un nouveau.");
      }
    }

    const passwordHash = await hashPassword(password);
    const user = await db.$transaction(async (tx) => {
      // Amorçage : le tout premier compte de la plateforme devient ADMIN.
      // Condition stricte (base vide) pour ne jamais se redéclencher ensuite ;
      // la transaction sérialisable empêche deux premiers comptes simultanés.
      const isFirstUser = (await tx.user.count()) === 0;
      const u = await tx.user.create({
        data: { email, username, passwordHash, ...(isFirstUser && { role: "ADMIN" as const }) },
        select: { id: true, email: true, username: true, role: true, createdAt: true },
      });
      if (player?.mode === "claim") {
        await tx.playerClaim.create({
          data: { userId: u.id, playerId: player.playerId, message: player.message || null },
        });
      } else if (player?.mode === "new") {
        await tx.player.create({
          data: { pseudo: username, userId: u.id, city: player.city || null },
        });
      }
      return u;
    }, { isolationLevel: "Serializable" });

    const token = await issueEmailVerificationToken(user.id);
    const verifyUrl = new URL(
      `/auth/verify-email/confirm?token=${token}`,
      request.nextUrl.origin,
    ).toString();
    try {
      await sendVerificationEmail(user.email, verifyUrl);
    } catch (err) {
      console.error("Échec de l'envoi de l'email de vérification :", err);
    }

    return created(user);
  } catch (e) {
    return handleApiError(e);
  }
}
