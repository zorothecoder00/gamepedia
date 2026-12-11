// ============================================================
// GAMEPEDIA TG — Import des 10 tournois EA FC sauvegardés dans public/
//
// Crée (ou met à jour) chaque tournoi avec son lien Challonge.
// Idempotent : upsert par slug, on peut le relancer sans doublon.
// Données reprises des pages Challonge (public/*.htm).
//
// Lancer avec : npx tsx prisma/import-challonge.ts
// (base locale uniquement — ne pas lancer sur la prod sans le vouloir)
// ============================================================

import "dotenv/config";
import { db } from "../lib/prisma";
import type { TournamentFormat, TournamentStatus } from "@prisma/client";

type Entry = {
  name: string;
  slug: string;
  challongeUrl: string;
  game: "fc25" | "fc26";
  format: TournamentFormat;
  formatDetail: string;
  players: number | null;
  organizer: string;
  startDate: string; // ISO UTC
  status: TournamentStatus;
};

const TOURNAMENTS: Entry[] = [
  { name: "BGALS4 FC25", slug: "bgals4-fc25", challongeUrl: "https://challonge.com/fr/7gidcg09", game: "fc25", format: "MIXED", formatDetail: "Groupes (5 → 3) puis élimination simple", players: 18, organizer: "GamingArenaLome", startDate: "2025-08-03T11:00:00Z", status: "COMPLETED" },
  { name: "Championnat des clubs FTES FC25", slug: "championnat-des-clubs-ftes-fc25", challongeUrl: "https://challonge.com/fr/p3vaf24p", game: "fc25", format: "DOUBLE_ELIMINATION", formatDetail: "Double élimination", players: 30, organizer: "FTES", startDate: "2025-12-20T11:59:00Z", status: "COMPLETED" },
  { name: "Exhibition FC 26", slug: "exhibition-fc-26", challongeUrl: "https://challonge.com/fr/8bf938gy", game: "fc26", format: "ROUND_ROBIN", formatDetail: "Round robin", players: 6, organizer: "Jordy11", startDate: "2026-09-13T19:30:00Z", status: "ONGOING" },
  { name: "Exhibition PlayHub FC 26", slug: "exhibition-playhub-fc-26", challongeUrl: "https://challonge.com/fr/hkg6vlg8", game: "fc26", format: "MIXED", formatDetail: "Groupes (4 → 2) puis élimination simple", players: 12, organizer: "Pierrekokou", startDate: "2025-10-25T17:00:00Z", status: "COMPLETED" },
  { name: "FIL Tournoi Samad FC26", slug: "fil-tournoi-samad-fc26", challongeUrl: "https://challonge.com/fr/filfc26", game: "fc26", format: "DOUBLE_ELIMINATION", formatDetail: "Double élimination", players: 9, organizer: "GamingArenaLome", startDate: "2025-12-06T15:00:00Z", status: "COMPLETED" },
  { name: "LTES FC26", slug: "ltes-fc26", challongeUrl: "https://challonge.com/4nyenl6o", game: "fc26", format: "MIXED", formatDetail: "Groupes (5 → 2) puis élimination simple", players: 11, organizer: "FTES", startDate: "2026-11-14T10:30:00Z", status: "COMPLETED" },
  { name: "Qualifications Championnat des clubs FTES PlayHub FC25", slug: "qualifications-championnat-des-clubs-ftes-playhub-fc25", challongeUrl: "https://challonge.com/3wsvvvtc", game: "fc25", format: "DOUBLE_ELIMINATION", formatDetail: "Double élimination", players: 21, organizer: "FTES", startDate: "2025-11-16T11:00:00Z", status: "COMPLETED" },
  { name: "Sowe Africa GameOn FC26", slug: "sowe-africa-gameon-fc26", challongeUrl: "https://challonge.com/fr/l7e96653", game: "fc26", format: "MIXED", formatDetail: "Groupes (5 → 4) puis double élimination", players: 10, organizer: "SoweAfricaGameOn", startDate: "2026-09-05T12:00:00Z", status: "COMPLETED" },
  { name: "Tournoi ScripzGaming228 V1 FC 26", slug: "tournoi-scripzgaming228-v1-fc-26", challongeUrl: "https://challonge.com/fr/46vz1gbt", game: "fc26", format: "MIXED", formatDetail: "Groupes (4 → 2) puis élimination simple", players: 10, organizer: "Pierrekokou", startDate: "2026-03-01T13:00:00Z", status: "COMPLETED" },
  { name: "Tournoi ScripzGaming228 V2 FC 26", slug: "tournoi-scripzgaming228-v2-fc-26", challongeUrl: "https://challonge.com/fr/ob8zbjab", game: "fc26", format: "ROUND_ROBIN", formatDetail: "Round robin (aller-retour)", players: 8, organizer: "Pierrekokou", startDate: "2026-08-22T14:37:00Z", status: "COMPLETED" },
];

async function upsertGame(name: string, slug: string) {
  return db.game.upsert({
    where: { slug },
    update: {},
    create: {
      name,
      slug,
      description: "Simulation de football par EA Sports.",
      genre: "Sports",
      format: "ONE_VS_ONE",
      platforms: "Console,PC",
      publisher: "EA Sports",
    },
  });
}

async function main() {
  const games = {
    fc25: await upsertGame("EA Sports FC 25", "ea-sports-fc-25"),
    fc26: await upsertGame("EA Sports FC 26", "ea-sports-fc-26"),
  };

  for (const t of TOURNAMENTS) {
    const data = {
      name: t.name,
      description: `Tournoi EA Sports FC — ${t.formatDetail}. Bracket complet sur Challonge.`,
      format: t.format,
      participantType: "SOLO" as const,
      maxParticipants: t.players,
      startDate: new Date(t.startDate),
      status: t.status,
      organizerName: t.organizer,
      challongeUrl: t.challongeUrl,
    };
    const tournament = await db.tournament.upsert({
      where: { slug: t.slug },
      update: data,
      create: { ...data, slug: t.slug },
    });
    await db.tournamentGame.upsert({
      where: { tournamentId_gameId: { tournamentId: tournament.id, gameId: games[t.game].id } },
      update: {},
      create: { tournamentId: tournament.id, gameId: games[t.game].id },
    });
    console.log(`✓ ${t.name} → ${t.challongeUrl}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
