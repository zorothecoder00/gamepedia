// ============================================================
// GAMEPEDIA TG — Import du « Championnat des clubs FTES FC27 »
//
// 26 décembre 2026 — https://challonge.com/5i9o17gq
// Sources : captures Challonge dans public/ (*_championnat_des_clubs_ftes_fc27.PNG)
// et page HTML (date, format, top 8).
//
// Changements de dernière minute, à la demande de l'organisation :
//   mozart → Godswill, babayaga → Darkvirus, Edoo → Le Génie ;
//   koro, absent, est retiré du tournoi.
//
// Les trois matchs de koro (0-3 par forfait) ne sont donc pas importés.
//
// Crée tout dans une seule transaction, après contrôle des poules et du
// classement déduit du bracket. Si le tournoi existe déjà sans ses poules, elles
// sont ajoutées avant la phase finale ; sinon rien n'est modifié.
// Simulation par défaut ; ajouter --apply pour écrire :
//   node --env-file=.env.production.bak --import tsx prisma/import-championnat-clubs-ftes-fc27.ts [--apply]
// ============================================================

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { db } from "../lib/prisma";
import { bracketPlacements } from "../lib/final-placements";
import { attributeTournamentPoints } from "../lib/points";

const SLUG = "championnat-des-clubs-ftes-fc27";
const apply = process.argv.includes("--apply");

/** [nom dans le tournoi, fiche existante (null = nouveau joueur), place]. */
const PLAYERS: [name: string, pseudo: string | null, place: number][] = [
  ["Ghostrasta", "xX_GhostRasta_Xx", 1],
  ["Khaos", "Khaos", 2],
  ["Dazaye", null, 3],
  ["Godswill", "Godswill", 4], // inscrit sous « mozart »
  ["Darkvirus", "Darkvirus", 5], // inscrit sous « babayaga »
  ["marchand blanc", "Marchandblanc", 5],
  ["Tin", null, 5],
  ["Le Génie", "Le Génie", 5], // inscrit sous « Edoo »
  // Sortis en poules : 3es puis 4es, départagés par leur bilan puis leurs « Pts »
  ["corazon", null, 9], // 3e C, 1V 1N 1D
  ["Betruger_30", null, 10], // 3e A, 1V 2D, 5 pts
  ["Ernest", null, 11], // 3e B, 1V 2D, 3 pts
  ["Chidi power", "Chidi power", 12], // 3e D, 0V 2D sans le forfait de koro
  ["Paul11", null, 13], // 4e B, 0V 3D, 4 pts
  ["Malcolm-XS", null, 14], // 4e A, 0V 3D, 1 pt
  ["marcosqui", null, 15], // 4e C, 0V 3D, 0 pt
];

type Score = [number: number, round: number, a: string, b: string, sa: number, sb: number];
const BRACKET: Score[] = [
  [1, 1, "Godswill", "Darkvirus", 7, 6],
  [2, 1, "marchand blanc", "Ghostrasta", 3, 5],
  [3, 1, "Khaos", "Tin", 6, 4],
  [4, 1, "Le Génie", "Dazaye", 4, 7],
  [5, 2, "Godswill", "Ghostrasta", 3, 12],
  [6, 2, "Khaos", "Dazaye", 4, 2],
  [7, 3, "Ghostrasta", "Khaos", 4, 3],
];
const THIRD: Score = [8, 3, "Godswill", "Dazaye", 4, 5];

/** Buts marqués : colonne « Pts » de Challonge (hors matchs contre koro). */
const POOLS: { name: string; goals: Record<string, number>; matches: Score[] }[] = [
  {
    name: "Groupe A",
    goals: { Godswill: 12, Dazaye: 17, Betruger_30: 5, "Malcolm-XS": 1 },
    matches: [
      [1, 1, "Malcolm-XS", "Betruger_30", 1, 5],
      [2, 1, "Dazaye", "Godswill", 2, 4],
      [3, 2, "Godswill", "Malcolm-XS", 4, 0],
      [4, 2, "Betruger_30", "Dazaye", 0, 7],
      [5, 3, "Dazaye", "Malcolm-XS", 8, 0],
      [6, 3, "Betruger_30", "Godswill", 0, 4],
    ],
  },
  {
    name: "Groupe B",
    goals: { Khaos: 20, Ghostrasta: 13, Ernest: 3, Paul11: 4 },
    matches: [
      [1, 1, "Khaos", "Ghostrasta", 3, 3],
      [2, 1, "Ernest", "Paul11", 3, 2],
      [3, 2, "Paul11", "Khaos", 2, 7],
      [4, 2, "Ghostrasta", "Ernest", 5, 0],
      [5, 3, "Ernest", "Khaos", 0, 10],
      [6, 3, "Ghostrasta", "Paul11", 5, 0],
    ],
  },
  {
    name: "Groupe C",
    goals: { "marchand blanc": 13, Tin: 7, corazon: 6, marcosqui: 0 },
    matches: [
      [1, 1, "corazon", "marcosqui", 3, 0],
      [2, 1, "marchand blanc", "Tin", 6, 3],
      [3, 2, "Tin", "corazon", 1, 1],
      [4, 2, "marcosqui", "marchand blanc", 0, 3],
      [5, 3, "marchand blanc", "corazon", 4, 2],
      [6, 3, "marcosqui", "Tin", 0, 3],
    ],
  },
  {
    name: "Groupe D",
    goals: { "Le Génie": 11 - 3, Darkvirus: 7 - 3, "Chidi power": 5 - 3 },
    matches: [
      [2, 1, "Le Génie", "Chidi power", 4, 2],
      [3, 2, "Chidi power", "Darkvirus", 0, 3],
      [5, 3, "Le Génie", "Darkvirus", 4, 1],
    ],
  },
];

/** Les buts marqués doivent être ceux des classements Challonge. */
function checkPools() {
  for (const pool of POOLS) {
    for (const [name, goals] of Object.entries(pool.goals)) {
      const total = pool.matches.reduce((n, [, , a, b, sa, sb]) => n + (a === name ? sa : b === name ? sb : 0), 0);
      if (total !== goals) throw new Error(`${pool.name}, ${name} : ${total} buts au lieu de ${goals}`);
    }
  }
}

const DESCRIPTION = `Championnat des clubs de la FTES sur EA Sports FC 27 : quatre poules (deux qualifiés par poule), puis élimination directe avec match pour la 3e place.

Classements des poules :
- Poule A : Godswill (3V), Dazaye (2V 1D), Betruger_30 (1V 2D), Malcolm-XS (3D)
- Poule B : Khaos (2V 1N), Ghostrasta (2V 1N), Ernest (1V 2D), Paul11 (3D)
- Poule C : marchand blanc (3V), Tin (1V 1N 1D), corazon (1V 1N 1D), marcosqui (3D)
- Poule D : Le Génie (2V), Darkvirus (1V 1D), Chidi power (2D)`;

function buildStages(id: (name: string) => string) {
  const toMatch = ([matchNumber, round, a, b, sa, sb]: Score) => ({
    matchNumber,
    round,
    status: "COMPLETED" as const,
    participants: [
      { playerId: id(a), slot: 1, score: sa, isWinner: sa === sb ? null : sa > sb },
      { playerId: id(b), slot: 2, score: sb, isWinner: sa === sb ? null : sb > sa },
    ],
  });
  const base = { format: "SINGLE_ELIMINATION" as const, bestOf: 1 };
  return [
    ...POOLS.map((p, i) => ({
      name: p.name,
      stageNumber: i + 1,
      format: "ROUND_ROBIN" as const,
      bestOf: 1,
      matches: p.matches.map(toMatch),
    })),
    { ...base, name: "Phase finale", stageNumber: 5, matches: BRACKET.map(toMatch) },
    { ...base, name: "Match pour la 3e place", stageNumber: 6, matches: [toMatch(THIRD)] },
  ];
}

/** Ajoute les poules à un tournoi importé avec sa seule phase finale. */
async function addPools(t: { id: string; stages: { id: string; name: string; format: string }[] }) {
  if (t.stages.some((s) => s.format === "ROUND_ROBIN")) {
    console.log("Le tournoi a déjà ses poules : rien à faire.");
    return;
  }
  const participants = await db.tournamentParticipant.findMany({
    where: { tournamentId: t.id },
    select: { playerId: true, pseudoUsed: true },
  });
  const stages = buildStages((name) => {
    const id = participants.find((p) => p.pseudoUsed === name)?.playerId;
    if (!id) throw new Error(`Participant introuvable : ${name}`);
    return id;
  });
  const finals = t.stages.map((s) => {
    const stage = stages.find((x) => x.name === s.name);
    if (!stage) throw new Error(`Phase inattendue : ${s.name}`);
    return { id: s.id, stageNumber: stage.stageNumber };
  });
  console.log("Le tournoi existe déjà : ajout des poules.");
  if (!apply) return;

  await db.$transaction(
    async (tx) => {
      for (const { id, stageNumber } of finals) await tx.tournamentStage.update({ where: { id }, data: { stageNumber } });
      for (const { matches, ...stage } of stages.filter((s) => s.format === "ROUND_ROBIN")) {
        await tx.tournamentStage.create({
          data: {
            ...stage,
            tournamentId: t.id,
            startDate: new Date("2026-12-26T11:30:00Z"),
            matches: { create: matches.map(({ participants, ...m }) => ({ ...m, participants: { create: participants } })) },
          },
        });
      }
      await tx.tournament.update({ where: { id: t.id }, data: { description: DESCRIPTION } });
    },
    { timeout: 60_000, maxWait: 15_000 }, // base distante
  );
  console.log("✓ Poules ajoutées");
}

async function main() {
  console.log(`Base : ${new URL(process.env.DATABASE_URL!).hostname} — ${apply ? "ÉCRITURE" : "simulation"}`);

  checkPools();
  // Le bracket doit redonner le top 8 publié par Challonge
  const placeOf = new Map(PLAYERS.map(([name, , place]) => [name, place]));
  const computed = bracketPlacements(
    buildStages((n) => n).map((s) => ({
      ...s,
      matches: s.matches.map((m) => ({ ...m, participants: m.participants.map((p) => ({ ...p, teamId: null })) })),
    })),
  );
  if (!computed || computed.size !== 8 || [...computed].some(([n, place]) => placeOf.get(n) !== place)) {
    throw new Error("Le bracket ne redonne pas le classement final");
  }

  const [aliases, players, game, existing, previous] = await Promise.all([
    db.playerAlias.findMany({ select: { pseudo: true, playerId: true, player: { select: { pseudo: true } } } }),
    db.player.findMany({ select: { id: true, pseudo: true } }),
    db.game.findUniqueOrThrow({ where: { slug: "ea-sports-fc-27" }, select: { id: true } }),
    db.tournament.findUnique({ where: { slug: SLUG }, select: { id: true, stages: { select: { id: true, name: true, format: true } } } }),
    db.tournament.findUnique({
      where: { slug: "championnat-des-clubs-ftes-fc25" },
      select: { name: true, edition: true, location: true, venue: true, organizerName: true },
    }),
  ]);
  console.log("Édition précédente :", JSON.stringify(previous));

  const key = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = new Map<string, string>();
  for (const [name, pseudo, place] of PLAYERS) {
    const same = aliases.find((a) => key(a.pseudo) === key(name));
    if (pseudo) {
      const player = players.find((p) => p.pseudo === pseudo);
      if (!player) throw new Error(`Fiche introuvable : ${pseudo}`);
      if (same && same.playerId !== player.id) throw new Error(`${name} est déjà un pseudo de ${same.player.pseudo}`);
      known.set(name, player.id);
    } else if (!existing && (same || players.some((p) => key(p.pseudo) === key(name)))) {
      throw new Error(`${name} existe déjà (${same?.player.pseudo}) : à rattacher`);
    }
    console.log(`  ${place}. ${name} → ${pseudo ?? "nouveau joueur"}`);
  }
  for (const s of buildStages((n) => n)) {
    console.log(`${s.stageNumber}. ${s.name}`);
    for (const { participants: [a, b] } of s.matches) console.log(`     ${a.playerId} ${a.score} – ${b.score} ${b.playerId}`);
  }
  if (existing) {
    await addPools(existing);
    return;
  }
  if (!apply) return;

  const startDate = new Date("2026-12-26T11:30:00Z");
  const tournamentId =
    await db.$transaction(
      async (tx) => {
        const ids = new Map(known);
        for (const [name, pseudo] of PLAYERS) {
          if (!pseudo) ids.set(name, (await tx.player.create({ data: { pseudo: name, name } })).id);
          if (!aliases.some((a) => a.pseudo === name)) {
            await tx.playerAlias.create({ data: { pseudo: name, playerId: ids.get(name)! } });
          }
        }
        const t = await tx.tournament.create({
          data: {
            slug: SLUG,
            name: "Championnat des clubs FTES FC27",
            edition: (previous?.edition ?? 1) + 1,
            description: DESCRIPTION,
            format: "MIXED",
            participantType: "SOLO",
            maxParticipants: 16,
            location: "Lomé, Togo",
            venue: "Stade de Kégué",
            startDate,
            endDate: new Date("2026-12-26T17:44:13Z"),
            status: "COMPLETED",
            organizerName: "FTES",
            challongeUrl: "https://challonge.com/5i9o17gq",
            games: { create: { gameId: game.id } },
            participants: {
              create: PLAYERS.map(([name, , place]) => ({
                playerId: ids.get(name)!,
                pseudoUsed: name,
                finalPlacement: place,
                isConfirmed: true,
                isEliminated: place !== 1,
              })),
            },
          },
        });
        for (const { matches, ...stage } of buildStages((n) => ids.get(n)!)) {
          await tx.tournamentStage.create({
            data: {
              ...stage,
              tournamentId: t.id,
              startDate,
              matches: { create: matches.map(({ participants, ...m }) => ({ ...m, participants: { create: participants } })) },
            },
          });
        }
        return t.id;
      },
      { timeout: 60_000, maxWait: 15_000 }, // base distante
    );
  console.log(`✓ Tournoi ${tournamentId}`);

  const points = await attributeTournamentPoints(tournamentId);
  console.log(`✓ ${points.created} attributions de points, ${points.entries} classés`);
  execFileSync("npx", ["tsx", "prisma/award-palmares-achievements.ts"], { stdio: "inherit", shell: true });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
