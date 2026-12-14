// ============================================================
// GAMEPEDIA TG — Mise à jour du classement final de LTES FC26
//
// Source : public/ltes_fc26.htm (page Challonge sauvegardée après la fin
// du tournoi : 16 joueurs, 4 groupes de 4, 2 qualifiés, puis élimination
// simple). Le classement est repris dans
// prisma/data/challonge-participants.json (clé "ltes-fc26").
// La page ne donne pas le classement des poules : les éliminés en
// poules connus restent sans place (null).
//
// Ne touche qu'à ce tournoi, puis recalcule les badges.
// Idempotent. Lancer avec : npx tsx prisma/import-ltes-fc26.ts
// ============================================================

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../lib/prisma";

type Row = { pseudo: string; seed: number | null; placement: number | null };
const ROWS: Row[] = JSON.parse(readFileSync(join(process.cwd(), "prisma", "data", "challonge-participants.json"), "utf-8"))["ltes-fc26"];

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
  const tournament = await db.tournament.update({
    where: { slug: "ltes-fc26" },
    data: {
      description: "Tournoi EA Sports FC — 4 groupes (4 → 2) puis élimination simple. Bracket complet sur Challonge.",
      format: "MIXED",
      maxParticipants: 16,
      startDate: new Date("2026-11-21T18:25:00Z"),
      endDate: new Date("2026-11-21T20:06:00Z"),
      status: "COMPLETED",
    },
  });
  console.log(`✓ ${tournament.name}`);

  for (const row of ROWS) {
    const playerId = await resolvePlayer(row.pseudo);
    const data = { pseudoUsed: row.pseudo, seed: row.seed, finalPlacement: row.placement, isConfirmed: true, isEliminated: row.placement !== 1 };
    await db.tournamentParticipant.upsert({
      where: { tournamentId_playerId: { tournamentId: tournament.id, playerId } },
      update: data,
      create: { ...data, tournamentId: tournament.id, playerId },
    });
    const pl = await db.player.findUnique({ where: { id: playerId }, select: { pseudo: true } });
    console.log(`  ${String(row.placement ?? "—").padStart(2)}. ${row.pseudo} → ${pl?.pseudo}`);
  }
  console.log(`  participants en base : ${await db.tournamentParticipant.count({ where: { tournamentId: tournament.id } })}`);
}

main()
  .then(() => execFileSync("npx", ["tsx", "prisma/award-palmares-achievements.ts"], { stdio: "inherit", shell: true }))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
