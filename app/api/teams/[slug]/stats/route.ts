import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, notFound, serverError } from "@/lib/api";
import { summarizePlacements } from "@/lib/placements";

type Params = { params: Promise<{ slug: string }> };

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { slug } = await params;
    const team = await db.team.findUnique({ where: { slug }, select: { id: true } });
    if (!team) return notFound("Équipe introuvable");

    const participations = await db.tournamentParticipant.findMany({
      where: { teamId: team.id },
      select: { tournamentId: true, finalPlacement: true, prizeWon: true, tournament: { select: { tier: true } } },
    });

    const wins = participations.filter((p) => p.finalPlacement === 1).length;
    const top3 = participations.filter((p) => p.finalPlacement !== null && p.finalPlacement <= 3).length;
    const totalPrize = participations.reduce((acc, p) => acc + (p.prizeWon ?? 0), 0);

    // Placement moyen interne : les non classés Challonge comptent en haut de tranche
    const tournamentIds = participations.map((p) => p.tournamentId);
    const all = tournamentIds.length
      ? await db.tournamentParticipant.findMany({
          where: { tournamentId: { in: tournamentIds } },
          select: { tournamentId: true, teamId: true, finalPlacement: true },
        })
      : [];
    const fields = new Map<string, typeof all>();
    for (const p of all) fields.set(p.tournamentId, [...(fields.get(p.tournamentId) ?? []), p]);
    const placements = summarizePlacements([...fields.values()], (p) => p.teamId === team.id);

    return ok({
      tournamentsPlayed: participations.length,
      wins,
      top3,
      totalPrize,
      averagePlacement: placements.averagePlacement,
      averageRelativePlacement: placements.averageRelativePlacement,
      placementsEstimated: placements.estimated,
    });
  } catch {
    return serverError();
  }
}
