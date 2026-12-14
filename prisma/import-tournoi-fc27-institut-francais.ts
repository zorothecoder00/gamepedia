// ============================================================
// GAMEPEDIA TG — Import du « Tournoi FC 27 Institut Français »
//
// Pas de lien de bracket : classement final transmis par l'organisation.
// Chaque joueur est rattaché à sa fiche existante (via ses pseudos),
// sinon une fiche est créée. Puis les badges Champion / Podium sont
// mis à jour (prisma/award-palmares-achievements.ts).
//
// Idempotent : relançable sans doublon (upsert partout).
// Lancer avec : npx tsx prisma/import-tournoi-fc27-institut-francais.ts 2026-12-01
//               (date du tournoi, AAAA-MM-JJ)
// ============================================================

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { db } from "../lib/prisma";

const SLUG = "tournoi-fc-27-institut-francais";

/** [pseudo tel qu'enregistré, place] — pseudos alignés sur les fiches existantes. */
const RANKING: [string, number][] = [
  ["Le Kokou", 1],
  ["Marchandblanc", 2],
  ["olevon", 3],
  ["PLAYMAKER", 4], // Jordy10
  ["Aminouflash", 5],
  ["Khaos", 5],
  ["xX_GhostRasta_Xx", 5],
  ["Dickxa", 8],
];

async function resolvePlayer(pseudo: string): Promise<string> {
  const alias =
    (await db.playerAlias.findUnique({ where: { pseudo } })) ??
    (await db.playerAlias.findFirst({ where: { pseudo: { equals: pseudo, mode: "insensitive" } } }));
  if (alias) return alias.playerId;
  const player = await db.player.upsert({ where: { pseudo }, update: {}, create: { pseudo, name: pseudo } });
  await db.playerAlias.upsert({ where: { pseudo }, update: {}, create: { pseudo, playerId: player.id } });
  return player.id;
}

async function main() {
  const date = process.argv[2];
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Usage : npx tsx prisma/import-tournoi-fc27-institut-francais.ts AAAA-MM-JJ");

  const game = await db.game.findUniqueOrThrow({ where: { slug: "ea-sports-fc-27" } });
  const data = {
    name: "Tournoi FC 27 Institut Français",
    description: "Tournoi EA Sports FC 27 organisé à l'Institut Français. Classement final communiqué par l'organisation (pas de bracket en ligne).",
    format: "SINGLE_ELIMINATION" as const,
    participantType: "SOLO" as const,
    maxParticipants: RANKING.length,
    location: "Lomé, Togo",
    venue: "Institut Français du Togo",
    startDate: new Date(`${date}T12:00:00Z`),
    status: "COMPLETED" as const,
    organizerName: "Institut Français",
  };
  const tournament = await db.tournament.upsert({ where: { slug: SLUG }, update: data, create: { ...data, slug: SLUG } });
  await db.tournamentGame.upsert({
    where: { tournamentId_gameId: { tournamentId: tournament.id, gameId: game.id } },
    update: {},
    create: { tournamentId: tournament.id, gameId: game.id },
  });
  console.log(`✓ ${tournament.name} (${date})`);

  for (const [pseudo, place] of RANKING) {
    const playerId = await resolvePlayer(pseudo);
    const p = { pseudoUsed: pseudo, finalPlacement: place, isConfirmed: true, isEliminated: place !== 1 };
    await db.tournamentParticipant.upsert({
      where: { tournamentId_playerId: { tournamentId: tournament.id, playerId } },
      update: p,
      create: { ...p, tournamentId: tournament.id, playerId },
    });
    const pl = await db.player.findUnique({ where: { id: playerId }, select: { pseudo: true, _count: { select: { soloTournamentEntries: true } } } });
    console.log(`  ${place}. ${pseudo} → ${pl?.pseudo} (${pl?._count.soloTournamentEntries} tournois)`);
  }
}

main()
  .then(() => {
    execFileSync("npx", ["tsx", "prisma/award-palmares-achievements.ts"], { stdio: "inherit", shell: true });
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
