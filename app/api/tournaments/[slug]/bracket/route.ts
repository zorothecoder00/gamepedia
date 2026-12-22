import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, notFound, serverError } from "@/lib/api";

type Params = { params: Promise<{ slug: string }> };

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { slug } = await params;
    const tournament = await db.tournament.findUnique({ where: { slug }, select: { id: true } });
    if (!tournament) return notFound("Tournoi introuvable");

    // Pseudo porté par chaque joueur dans CE tournoi (peut différer du principal)
    const entries = await db.tournamentParticipant.findMany({
      where: { tournamentId: tournament.id, playerId: { not: null } },
      select: { playerId: true, pseudoUsed: true },
    });
    const pseudoUsed = new Map(entries.map((e) => [e.playerId, e.pseudoUsed]));

    const stages = await db.tournamentStage.findMany({
      where: { tournamentId: tournament.id },
      orderBy: { stageNumber: "asc" },
      include: {
        matches: {
          orderBy: [{ round: "asc" }, { matchNumber: "asc" }, { scheduledAt: "asc" }],
          include: {
            participants: {
              orderBy: { slot: "asc" },
              include: {
                team: { select: { name: true, tag: true } },
                // Tournois SOLO : le participant est un joueur
                player: { select: { pseudo: true } },
              },
            },
          },
        },
      },
    });

    return ok(
      stages.map((stage) => ({
        ...stage,
        matches: stage.matches.map((match) => ({
          ...match,
          participants: match.participants.map((p) => ({
            ...p,
            pseudoUsed: pseudoUsed.get(p.playerId) ?? null,
          })),
        })),
      })),
    );
  } catch {
    return serverError();
  }
}
