// ============================================================
// GAMEPEDIA TG — Saisons, barème et classements initiaux
//
// Pour chaque jeu ayant au moins un tournoi :
//   - crée une saison active si le jeu n'a aucune saison
//     (début = premier tournoi du jeu, sans date de fin) ;
//   - crée le barème générique du tier C s'il n'existe pas ;
//   - attribue les points des tournois terminés et calcule le classement.
//
// Idempotent. Simulation par défaut ; ajouter --apply pour écrire :
//   node --env-file=.env.production.bak --import tsx prisma/init-seasons-and-points.ts [--apply]
// ============================================================

import "dotenv/config";
import { db } from "../lib/prisma";
import { attributeTournamentPoints } from "../lib/points";

const TIER = "C" as const;
const POINTS = [100, 70, 50, 40, 20, 20, 20, 20, 10, 10, 10, 10, 10, 10, 10, 10];
const apply = process.argv.includes("--apply");

async function main() {
  console.log(`Base : ${new URL(process.env.DATABASE_URL!).hostname} — ${apply ? "ÉCRITURE" : "simulation"}`);

  const games = await db.game.findMany({
    where: { tournamentGames: { some: {} } },
    select: {
      id: true,
      name: true,
      seasons: { select: { id: true } },
      tournamentGames: { select: { tournament: { select: { id: true, name: true, status: true, startDate: true } } } },
    },
    orderBy: { name: "asc" },
  });

  for (const game of games) {
    const tournaments = game.tournamentGames
      .map((tg) => tg.tournament)
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
    const start = tournaments[0].startDate;
    console.log(`\n${game.name} (${tournaments.length} tournois)`);

    if (game.seasons.length === 0) {
      console.log(`  + saison « Saison ${game.name} », dès le ${start.toISOString().slice(0, 10)}`);
      if (apply) {
        await db.season.create({
          data: { gameId: game.id, name: `Saison ${game.name}`, year: start.getUTCFullYear(), startDate: start, isActive: true },
        });
      }
    }

    // seasonId null : le barème vaudra aussi pour les saisons suivantes
    const rules = await db.pointRule.count({ where: { gameId: game.id, tier: TIER, seasonId: null } });
    if (rules === 0) {
      console.log(`  + barème tier ${TIER} (${POINTS.length} places)`);
      if (apply) {
        await db.pointRule.createMany({
          data: POINTS.map((pointsAwarded, i) => ({ gameId: game.id, tier: TIER, placement: i + 1, pointsAwarded })),
        });
      }
    }

    for (const t of tournaments.filter((t) => t.status === "COMPLETED")) {
      if (!apply) {
        console.log(`  → points à attribuer : ${t.name}`);
        continue;
      }
      const r = await attributeTournamentPoints(t.id);
      console.log(`  → ${t.name} : ${r.created} attributions, ${r.entries} classés`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
