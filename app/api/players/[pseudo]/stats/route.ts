import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { ok, notFound, serverError } from "@/lib/api";
import { summarizePlacements } from "@/lib/placements";

type Params = { params: Promise<{ pseudo: string }> };

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { pseudo } = await params;

    const player = await db.player.findUnique({
      where: { pseudo },
      select: { id: true, pseudo: true },
    });
    if (!player) return notFound("Joueur introuvable");

    const [rankingEntries, participations] = await Promise.all([
      db.rankingEntry.findMany({
        where: { playerId: player.id },
        include: { season: true, game: true },
        orderBy: { totalPoints: "desc" },
      }),
      db.tournamentParticipant.findMany({
        where: { playerId: player.id },
        include: { tournament: { select: { name: true, tier: true } } },
      }),
    ]);

    const wins = participations.filter((p) => p.finalPlacement === 1).length;
    const top3 = participations.filter((p) => p.finalPlacement !== null && p.finalPlacement <= 3).length;
    const totalPrize = participations.reduce((acc, p) => acc + (p.prizeWon ?? 0), 0);

    // Placement moyen interne : les non classés Challonge comptent en haut de tranche
    const placements = await placementSummary(participations.map((p) => p.tournamentId), (p) => p.playerId === player.id);

    return ok({
      player: { id: player.id, pseudo: player.pseudo },
      rankings: rankingEntries,
      summary: {
        tournamentsPlayed: participations.length,
        wins,
        top3,
        totalPrize,
        averagePlacement: placements.averagePlacement,
        averageRelativePlacement: placements.averageRelativePlacement,
        placementsEstimated: placements.estimated,
      },
    });
  } catch {
    return serverError();
  }
}

async function placementSummary(
  tournamentIds: string[],
  isMine: (p: { playerId: string | null; teamId: string | null }) => boolean,
) {
  const all = tournamentIds.length
    ? await db.tournamentParticipant.findMany({
        where: { tournamentId: { in: tournamentIds } },
        select: { tournamentId: true, playerId: true, teamId: true, finalPlacement: true },
      })
    : [];
  const fields = new Map<string, typeof all>();
  for (const p of all) fields.set(p.tournamentId, [...(fields.get(p.tournamentId) ?? []), p]);
  return summarizePlacements([...fields.values()], isMine);
}
