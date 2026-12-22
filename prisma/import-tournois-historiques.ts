// ============================================================
// GAMEPEDIA TG — Import des tournois historiques (FIFA 19 → FC 25)
//
// Résultats transmis de mémoire, sans bracket ni classement complet :
// seules les places connues sont enregistrées. Conséquences :
// - maxParticipants reste nul (nombre de joueurs inconnu) ;
// - le format réel est inconnu : SINGLE_ELIMINATION par défaut (champ requis) ;
// - si la date est inconnue, on met le 1er janvier de l'année probable
//   (1er du mois si seul le mois est connu), signalé dans la description.
//
// Idempotent : relançable sans doublon (upsert partout). Pour compléter un
// classement, ajouter des lignes dans `ranking` puis relancer.
// Lancer avec : npx tsx prisma/import-tournois-historiques.ts
// (base locale par défaut — ne pas lancer sur la prod sans le vouloir)
// ============================================================

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { db } from "../lib/prisma";

const GAMES = {
  "fifa-19": "FIFA 19",
  "fifa-20": "FIFA 20",
  "fifa-21": "FIFA 21",
  "fifa-22": "FIFA 22",
  "fifa-23": "FIFA 23",
  "ea-sports-fc-25": "EA Sports FC 25",
} as const;

type Entry = {
  slug: string;
  name: string;
  game: keyof typeof GAMES;
  date: string; // AAAA-MM-JJ
  precision: "mois" | "annee"; // ce qui est réellement connu ou estimé
  edition?: number;
  platform?: string;
  location?: string;
  venue?: string;
  ranking: [string, number][];
};

const LOME = "Lomé, Togo";

const TOURNAMENTS: Entry[] = [
  { slug: "lome-fifa-event-fifa-19-xbox-one", name: "Lomé FIFA Event FIFA 19 (Xbox One)", game: "fifa-19", date: "2019-05-01", precision: "mois", platform: "Xbox One", location: LOME, ranking: [["Ragewin", 1]] },
  { slug: "lome-fifa-event-fifa-19-xbox-360", name: "Lomé FIFA Event FIFA 19 (Xbox 360)", game: "fifa-19", date: "2019-05-01", precision: "mois", platform: "Xbox 360", location: LOME, ranking: [["Ragewin", 1]] },
  { slug: "lome-fifa-event-fifa-19-ps4", name: "Lomé FIFA Event FIFA 19 (PS4)", game: "fifa-19", date: "2019-05-01", precision: "mois", platform: "PS4", location: LOME, ranking: [["Ragewin", 2]] },
  { slug: "tournoi-eledji-fifa-19", name: "Tournoi Eledji FIFA 19", game: "fifa-19", date: "2019-08-01", precision: "mois", location: LOME, venue: "Institut Français du Togo", ranking: [["Ragewin", 1]] },
  { slug: "moov-summer-fifa-19", name: "Moov Summer FIFA 19", game: "fifa-19", date: "2019-09-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "the-last-tournament-level-up-fifa-20", name: "The Last Tournament Level Up FIFA 20", game: "fifa-20", date: "2020-10-01", precision: "mois", ranking: [["Ragewin", 1], ["LordVirus", 2], ["Mothax", 3]] },
  { slug: "african-esports-championship-qualifier-fifa-21", name: "African Esports Championship Qualifier FIFA 21", game: "fifa-21", date: "2020-11-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "africa-game-on-2-fifa-21", name: "Africa Game On 2e édition FIFA 21", edition: 2, game: "fifa-21", date: "2021-01-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "level-up-tournament-fifa-21", name: "Level Up Tournament FIFA 21", game: "fifa-21", date: "2021-06-01", precision: "mois", ranking: [["LordVirus", 1], ["Ragewin", 2]] },
  { slug: "africa-game-on-3", name: "Africa Game On 3e édition", edition: 3, game: "fifa-22", date: "2021-10-01", precision: "mois", ranking: [["LordVirus", 1], ["Ragewin", 2]] },
  { slug: "moov-africa-gaming-league-2022", name: "Moov Africa Gaming League", game: "fifa-22", date: "2022-04-01", precision: "mois", location: "Bénin", ranking: [["LordVirus", 1], ["Ragewin", 2]] },
  { slug: "level-up-world-challenge", name: "Level Up World Challenge", game: "fifa-23", date: "2022-12-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "gaming-arena-lome-1", name: "Gaming Arena Lomé 1re édition", edition: 1, game: "fifa-23", date: "2023-04-01", precision: "mois", location: LOME, ranking: [["Ragewin", 1]] },
  { slug: "tournoi-xenox-2023", name: "Tournoi Xenox", game: "fifa-23", date: "2023-08-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "tournoi-gameland-2023", name: "Tournoi Gameland", game: "fifa-23", date: "2023-08-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "gaming-arena-lome-2", name: "Gaming Arena Lomé 2e édition", edition: 2, game: "fifa-23", date: "2023-08-01", precision: "mois", location: LOME, ranking: [["Danny", 1], ["Ragewin", 2], ["Jamal", 3], ["Mothax", 4], ["Italian Mafia", 5], ["BABAYAGA", 5]] },
  { slug: "africa-game-on-4", name: "Africa Game On 4e édition", edition: 4, game: "fifa-23", date: "2023-09-01", precision: "mois", ranking: [["Ragewin", 1]] },
  { slug: "gaming-arena-lome-3", name: "Gaming Arena Lomé 3e édition", edition: 3, game: "ea-sports-fc-25", date: "2024-12-01", precision: "mois", location: LOME, ranking: [["Ragewin", 1], ["Jamal", 2], ["LordVirus", 3]] },
];

/** Identités connues, renseignées sans écraser un vrai nom déjà saisi. */
const IDENTITIES: { pseudo: string; name: string; firstName?: string; lastName?: string; aliases?: string[] }[] = [
  { pseudo: "Danny", name: "AZIATSI Daniel", firstName: "Daniel", lastName: "AZIATSI" },
  { pseudo: "John Wick", name: "Nestor", firstName: "Nestor", aliases: ["BABAYAGA", "Nestor"] }, // 2e du Championnat des clubs FTES
];

async function resolvePlayer(pseudo: string): Promise<string> {
  const alias =
    (await db.playerAlias.findUnique({ where: { pseudo } })) ??
    (await db.playerAlias.findFirst({ where: { pseudo: { equals: pseudo, mode: "insensitive" } } }));
  if (alias) return alias.playerId;
  const player = await db.player.upsert({ where: { pseudo }, update: {}, create: { pseudo, name: pseudo } });
  await db.playerAlias.upsert({ where: { pseudo }, update: {}, create: { pseudo, playerId: player.id } });
  console.log(`  + fiche joueur : ${pseudo}`);
  return player.id;
}

function describe(t: Entry): string {
  const month = new Date(`${t.date}T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  return [
    t.platform && `Tournoi joué sur ${t.platform}.`,
    "Classement partiel : seules les places connues sont affichées, le format et le nombre de participants restent à confirmer.",
    t.precision === "mois" ? `Joué en ${month} (jour exact inconnu).` : "Date approximative, à confirmer.",
  ]
    .filter(Boolean)
    .join(" ");
}

async function main() {
  const gameIds = new Map<string, string>();
  for (const [slug, name] of Object.entries(GAMES)) {
    const game = await db.game.upsert({
      where: { slug },
      update: {},
      create: { name, slug, description: "Simulation de football par EA Sports.", genre: "Sports", format: "ONE_VS_ONE", platforms: "Console,PC", publisher: "EA Sports" },
    });
    gameIds.set(slug, game.id);
  }

  // Avant les tournois : les pseudos ci-dessous doivent déjà pointer vers la bonne fiche
  for (const { pseudo, aliases = [], ...identity } of IDENTITIES) {
    const id = await resolvePlayer(pseudo);
    const player = await db.player.findUniqueOrThrow({ where: { id } });
    // name vaut le pseudo tant que le vrai nom n'est pas connu
    if (!player.name || player.name === player.pseudo) await db.player.update({ where: { id }, data: identity });
    for (const a of aliases) await db.playerAlias.upsert({ where: { pseudo: a }, update: {}, create: { pseudo: a, playerId: id } });
  }

  for (const t of TOURNAMENTS) {
    const data = {
      name: t.name,
      edition: t.edition ?? 1,
      description: describe(t),
      format: "SINGLE_ELIMINATION" as const,
      participantType: "SOLO" as const,
      location: t.location ?? null,
      venue: t.venue ?? null,
      startDate: new Date(`${t.date}T12:00:00Z`),
      status: "COMPLETED" as const,
    };
    const tournament = await db.tournament.upsert({ where: { slug: t.slug }, update: data, create: { ...data, slug: t.slug } });
    const key = { tournamentId: tournament.id, gameId: gameIds.get(t.game)! };
    await db.tournamentGame.upsert({ where: { tournamentId_gameId: key }, update: {}, create: key });
    // Badges déjà attribués : suivre la date du tournoi si elle a été corrigée
    await db.playerAchievement.updateMany({ where: { tournamentId: tournament.id }, data: { awardedAt: tournament.startDate } });
    console.log(`✓ ${t.name}`);
    for (const [pseudo, place] of t.ranking) {
      const playerId = await resolvePlayer(pseudo);
      const p = { pseudoUsed: pseudo, finalPlacement: place, isConfirmed: true, isEliminated: place !== 1 };
      await db.tournamentParticipant.upsert({
        where: { tournamentId_playerId: { tournamentId: tournament.id, playerId } },
        update: p,
        create: { ...p, tournamentId: tournament.id, playerId },
      });
      console.log(`  ${place}. ${pseudo}`);
    }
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
