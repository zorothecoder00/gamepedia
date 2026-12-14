// ============================================================
// GAMEPEDIA TG — Import du tournoi "FIL 2026 EAFC 27"
//
// 2e édition du FIL Tournoi Samad (1re : fil-tournoi-samad-fc26).
// Source : https://www.miabe-esport.community/#t=cmwshrjbe0003gyl9lwsvs9pp
// Données : prisma/data/fil-2026-eafc-27.json (API publique Miabe Esport),
// page sauvegardée : public/fil_2026_eafc_27.htm
//
// 1. Crée le jeu EA Sports FC 27 et le tournoi (edition = 2).
// 2. Rattache chaque participant à son joueur existant (via ses pseudos),
//    ou crée le joueur s'il est inconnu → Historique / Palmarès.
// 3. Met à jour les achievements des participants à partir de tout leur
//    historique : Champion de tournoi, Podium, Vétéran (10 tournois).
//
// Idempotent : relançable sans doublon (upsert partout).
// Lancer avec : npx tsx prisma/import-fil-2026-eafc-27.ts
// ============================================================

import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../lib/prisma";

const SLUG = "fil-2026-eafc-27";
const URL = "https://www.miabe-esport.community/#t=cmwshrjbe0003gyl9lwsvs9pp";

type Ranked = { id: string; name: string; place: number };
const state: { finalRanking: Ranked[] } = JSON.parse(
  readFileSync(join(process.cwd(), "prisma", "data", "fil-2026-eafc-27.json"), "utf-8"),
);

/** Pseudo Miabe → pseudo (alias) déjà connu en base, quand il diffère. */
const KNOWN_AS: Record<string, string> = {
  PLAYMAKER: "playmaker", // Jordy10
  LeKokou: "Le Kokou",
  RyukSlayer: "Ryukslaye",
};

const ACHIEVEMENTS = {
  champion: { name: "Champion de tournoi", description: "Remporter un tournoi.", icon: "🥇", category: "Palmares", rarity: "Rare" },
  podium: { name: "Podium", description: "Terminer dans le top 3 d'un tournoi.", icon: "🥉", category: "Palmares", rarity: "Commun" },
};

async function resolvePlayer(pseudo: string): Promise<string> {
  const lookup = KNOWN_AS[pseudo] ?? pseudo;
  const alias =
    (await db.playerAlias.findUnique({ where: { pseudo: lookup } })) ??
    (await db.playerAlias.findFirst({ where: { pseudo: { equals: lookup, mode: "insensitive" } } }));
  if (alias) {
    // Garde la trace du pseudo exact utilisé sur Miabe
    if (alias.pseudo !== pseudo) {
      await db.playerAlias.upsert({ where: { pseudo }, update: {}, create: { pseudo, playerId: alias.playerId } });
    }
    return alias.playerId;
  }
  const player = await db.player.upsert({ where: { pseudo }, update: {}, create: { pseudo, name: pseudo } });
  await db.playerAlias.upsert({ where: { pseudo }, update: {}, create: { pseudo, playerId: player.id } });
  return player.id;
}

async function main() {
  const game = await db.game.upsert({
    where: { slug: "ea-sports-fc-27" },
    update: {},
    create: {
      name: "EA Sports FC 27",
      slug: "ea-sports-fc-27",
      description: "Simulation de football par EA Sports.",
      genre: "Sports",
      format: "ONE_VS_ONE",
      platforms: "Console,PC",
      publisher: "EA Sports",
    },
  });

  const data = {
    name: "FIL 2026 EAFC 27",
    edition: 2,
    description:
      "2e édition du FIL Tournoi Samad (1re édition : FIL Tournoi Samad FC26), dans le cadre des FIL26 Esport Series. " +
      "Tournoi EA Sports FC 27 — 2 poules de 4 (round robin, 2 qualifiés par poule) puis élimination simple, finale en Bo3. " +
      "Résultats complets sur Miabe Esport.",
    format: "MIXED" as const,
    participantType: "SOLO" as const,
    maxParticipants: state.finalRanking.length,
    location: "Lomé, Togo",
    venue: "CETEF Togo 2000",
    startDate: new Date("2026-12-13T09:00:00Z"),
    status: "COMPLETED" as const,
    organizerName: "FIL26 Esport Series",
    challongeUrl: URL,
  };
  const tournament = await db.tournament.upsert({ where: { slug: SLUG }, update: data, create: { ...data, slug: SLUG } });
  await db.tournamentGame.upsert({
    where: { tournamentId_gameId: { tournamentId: tournament.id, gameId: game.id } },
    update: {},
    create: { tournamentId: tournament.id, gameId: game.id },
  });
  console.log(`✓ ${tournament.name} (${tournament.id})`);

  // Participants
  const playerIds: string[] = [];
  for (const r of state.finalRanking) {
    const playerId = await resolvePlayer(r.name);
    playerIds.push(playerId);
    const p = { pseudoUsed: r.name, finalPlacement: r.place, isConfirmed: true, isEliminated: r.place !== 1 };
    await db.tournamentParticipant.upsert({
      where: { tournamentId_playerId: { tournamentId: tournament.id, playerId } },
      update: p,
      create: { ...p, tournamentId: tournament.id, playerId },
    });
    const pl = await db.player.findUnique({ where: { id: playerId }, select: { pseudo: true } });
    console.log(`  ${r.place}. ${r.name} → ${pl?.pseudo}`);
  }

  // Achievements (sur tout l'historique de chaque participant)
  const champion = await db.achievement.upsert({ where: { name: ACHIEVEMENTS.champion.name }, update: {}, create: ACHIEVEMENTS.champion });
  const podium = await db.achievement.upsert({ where: { name: ACHIEVEMENTS.podium.name }, update: {}, create: ACHIEVEMENTS.podium });
  const veteran = await db.achievement.findUnique({ where: { name: "Vétéran" } });

  for (const playerId of playerIds) {
    const parts = await db.tournamentParticipant.findMany({
      where: { playerId },
      include: { tournament: { select: { id: true, name: true, startDate: true } } },
      orderBy: { tournament: { startDate: "asc" } },
    });
    const awards: { achievementId: string; t: (typeof parts)[number]["tournament"]; label: string }[] = [];
    const firstWin = parts.find((p) => p.finalPlacement === 1);
    if (firstWin) awards.push({ achievementId: champion.id, t: firstWin.tournament, label: "Champion" });
    const firstPodium = parts.find((p) => p.finalPlacement !== null && p.finalPlacement <= 3);
    if (firstPodium) awards.push({ achievementId: podium.id, t: firstPodium.tournament, label: `Top ${firstPodium.finalPlacement}` });
    if (veteran && parts.length >= 10) awards.push({ achievementId: veteran.id, t: parts[9].tournament, label: "10e tournoi" });

    for (const a of awards) {
      await db.playerAchievement.upsert({
        where: { playerId_achievementId: { playerId, achievementId: a.achievementId } },
        update: {},
        create: { playerId, achievementId: a.achievementId, tournamentId: a.t.id, context: `${a.label} — ${a.t.name}`, awardedAt: a.t.startDate },
      });
    }
    const pl = await db.player.findUnique({
      where: { id: playerId },
      select: { pseudo: true, achievements: { select: { achievement: { select: { name: true } } } } },
    });
    console.log(`  ${pl?.pseudo}: ${parts.length} tournois, achievements = [${pl?.achievements.map((x) => x.achievement.name).join(", ")}]`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
