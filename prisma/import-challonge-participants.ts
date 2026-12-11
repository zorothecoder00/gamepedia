// ============================================================
// GAMEPEDIA TG — Import des participants des 10 tournois Challonge
//
// Source : prisma/data/challonge-participants.json (extrait des pages
// Challonge de public/*.htm : pseudo, seed, classement final).
//
// Identité : un joueur (Player) peut avoir plusieurs pseudos (PlayerAlias).
// - Un pseudo déjà connu (alias existant) est rattaché à son joueur, même
//   si ce joueur a été fusionné avec un autre entre-temps.
// - Sinon, les pseudos identiques à la casse/aux accents/espaces près
//   ("Danny" / "DANNY", "theGoalpoacher" / "the goalpoacher") sont
//   regroupés sur un même joueur ; les autres créent un nouveau joueur.
// Les fusions plus fines (ex. "Khaos" = "Roronoa Zoro") se font ensuite
// en déplaçant les alias et participations vers le bon joueur.
//
// Idempotent : relançable sans doublon (upsert partout).
// Lancer avec : npx tsx prisma/import-challonge-participants.ts
// ============================================================

import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../lib/prisma";

type Row = { pseudo: string; seed: number | null; placement: number | null };

const DATA: Record<string, Row[]> = JSON.parse(
  readFileSync(join(process.cwd(), "prisma", "data", "challonge-participants.json"), "utf-8"),
);

/** Clé de regroupement : minuscules, sans accents ni ponctuation/espaces. */
function pseudoKey(pseudo: string): string {
  return pseudo
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function main() {
  // Index des alias déjà en base : clé normalisée → playerId
  const byKey = new Map<string, string>();
  for (const a of await db.playerAlias.findMany()) byKey.set(pseudoKey(a.pseudo), a.playerId);

  async function resolvePlayer(pseudo: string): Promise<string> {
    const exact = await db.playerAlias.findUnique({ where: { pseudo } });
    if (exact) return exact.playerId;

    const key = pseudoKey(pseudo);
    let playerId = byKey.get(key);
    if (!playerId) {
      // Le pseudo principal doit être unique : on suffixe en cas de collision
      // avec un joueur existant non lié (cas improbable).
      let main = pseudo;
      for (let i = 2; await db.player.findUnique({ where: { pseudo: main } }); i++) main = `${pseudo} (${i})`;
      const player = await db.player.create({ data: { pseudo: main, name: pseudo } });
      playerId = player.id;
      byKey.set(key, playerId);
    }
    await db.playerAlias.create({ data: { pseudo, playerId } });
    return playerId;
  }

  let total = 0;
  for (const [slug, rows] of Object.entries(DATA)) {
    const tournament = await db.tournament.findUnique({ where: { slug } });
    if (!tournament) {
      console.warn(`⚠ Tournoi introuvable : ${slug} (lancer d'abord import-challonge.ts)`);
      continue;
    }
    for (const row of rows) {
      const playerId = await resolvePlayer(row.pseudo);
      const data = {
        pseudoUsed: row.pseudo,
        seed: row.seed,
        finalPlacement: row.placement,
        isConfirmed: true,
        isEliminated: tournament.status === "COMPLETED" && row.placement !== 1,
      };
      await db.tournamentParticipant.upsert({
        where: { tournamentId_playerId: { tournamentId: tournament.id, playerId } },
        update: data,
        create: { ...data, tournamentId: tournament.id, playerId },
      });
      total++;
    }
    console.log(`✓ ${tournament.name} : ${rows.length} participants`);
  }

  const players = await db.player.count({ where: { aliases: { some: {} } } });
  console.log(`\n${total} participations, ${players} joueurs distincts.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
