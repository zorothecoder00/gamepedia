// ============================================================
// GAMEPEDIA TG — Attribution des badges de palmarès à tous les joueurs
//
// Parcourt l'historique de chaque joueur (participations aux tournois)
// et attribue :
//   - « Champion de tournoi » : au moins une victoire (place 1)
//   - « Podium »              : au moins un top 3
//   - « Vétéran »             : 10 tournois joués
// Le badge pointe vers le premier tournoi qui l'a débloqué (date et contexte).
//
// Les tournois de démo du seed (prisma/seed.ts) sont ignorés.
// Idempotent : un badge déjà attribué n'est pas modifié.
// Lancer avec : npx tsx prisma/award-palmares-achievements.ts
// ============================================================

import "dotenv/config";
import { db } from "../lib/prisma";

const ACHIEVEMENTS = {
  champion: { name: "Champion de tournoi", description: "Remporter un tournoi.", icon: "🥇", category: "Palmares", rarity: "Rare" },
  podium: { name: "Podium", description: "Terminer dans le top 3 d'un tournoi.", icon: "🥉", category: "Palmares", rarity: "Commun" },
};

/** Tournois fictifs créés par prisma/seed.ts : ne débloquent aucun badge. */
const DEMO_TOURNAMENTS = ["valorant-open-togo-2026", "fifa-solo-cup-lome-2026", "free-fire-squad-battle-2026"];

async function main() {
  const champion = await db.achievement.upsert({ where: { name: ACHIEVEMENTS.champion.name }, update: {}, create: ACHIEVEMENTS.champion });
  const podium = await db.achievement.upsert({ where: { name: ACHIEVEMENTS.podium.name }, update: {}, create: ACHIEVEMENTS.podium });

  const players = await db.player.findMany({
    where: { soloTournamentEntries: { some: { finalPlacement: { lte: 3 }, tournament: { slug: { notIn: DEMO_TOURNAMENTS } } } } },
    select: {
      id: true,
      pseudo: true,
      achievements: { select: { achievementId: true } },
      soloTournamentEntries: {
        where: { finalPlacement: { lte: 3 }, tournament: { slug: { notIn: DEMO_TOURNAMENTS } } },
        select: { finalPlacement: true, tournament: { select: { id: true, name: true, startDate: true } } },
        orderBy: { tournament: { startDate: "asc" } },
      },
    },
    orderBy: { pseudo: "asc" },
  });

  let added = 0;
  for (const p of players) {
    const has = new Set(p.achievements.map((a) => a.achievementId));
    const firstWin = p.soloTournamentEntries.find((e) => e.finalPlacement === 1);
    const firstPodium = p.soloTournamentEntries[0];
    const todo = [
      firstWin && { a: champion, e: firstWin, label: "Champion" },
      firstPodium && { a: podium, e: firstPodium, label: `Top ${firstPodium.finalPlacement}` },
    ].filter((x): x is NonNullable<typeof x> => Boolean(x) && !has.has(x!.a.id));

    for (const { a, e, label } of todo) {
      await db.playerAchievement.create({
        data: { playerId: p.id, achievementId: a.id, tournamentId: e.tournament.id, context: `${label} — ${e.tournament.name}`, awardedAt: e.tournament.startDate },
      });
      added++;
    }
    const wins = p.soloTournamentEntries.filter((e) => e.finalPlacement === 1).length;
    console.log(`${p.pseudo.padEnd(20)} ${wins} victoire(s), ${p.soloTournamentEntries.length} podium(s)${todo.length ? `  + ${todo.map((t) => t.a.name).join(", ")}` : ""}`);
  }
  console.log(`\n${added} badge(s) ajouté(s) sur ${players.length} joueurs avec un podium.`);

  // Vétéran : 10 tournois joués (hors démo)
  const veteran = await db.achievement.upsert({
    where: { name: "Vétéran" },
    update: {},
    create: { name: "Vétéran", description: "Participer à 10 tournois.", icon: "🎖️", category: "Participation", rarity: "Commun" },
  });
  if (veteran) {
    const all = await db.player.findMany({
      where: { achievements: { none: { achievementId: veteran.id } } },
      select: {
        id: true,
        pseudo: true,
        soloTournamentEntries: {
          where: { tournament: { slug: { notIn: DEMO_TOURNAMENTS } } },
          select: { tournament: { select: { id: true, name: true, startDate: true } } },
          orderBy: { tournament: { startDate: "asc" } },
        },
      },
    });
    for (const p of all.filter((x) => x.soloTournamentEntries.length >= 10)) {
      const t = p.soloTournamentEntries[9].tournament;
      await db.playerAchievement.create({
        data: { playerId: p.id, achievementId: veteran.id, tournamentId: t.id, context: `10e tournoi — ${t.name}`, awardedAt: t.startDate },
      });
      console.log(`${p.pseudo} : + Vétéran (${p.soloTournamentEntries.length} tournois)`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
