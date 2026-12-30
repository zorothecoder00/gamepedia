// ============================================================
// GAMEPEDIA TG — Import du « Tournoi FC 27 du Treize »
//
// Dimanche 27 décembre 2026, au Treize (Lomé).
// Sources : affiche de la phase de poules
// (public/tournoi_fc27_du_treize.jpeg) ; demi-finales, finale et
// 3e place communiquées par l'organisation.
//
// Crée le tournoi, les joueurs inconnus, les participants, les phases et
// les matchs dans une seule transaction, après contrôle des classements de
// poule de l'affiche. Puis attribue les points et met à jour les badges.
//
// Si le tournoi existe déjà, seuls les placements, points et badges sont mis à jour.
// Simulation par défaut ; ajouter --apply pour écrire :
//   node --env-file=.env.production.bak --import tsx prisma/import-tournoi-fc27-du-treize.ts [--apply]
// ============================================================

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { db } from "../lib/prisma";
import { bracketPlacements } from "../lib/final-placements";
import { attributeTournamentPoints } from "../lib/points";

const SLUG = "tournoi-fc27-du-treize";
const apply = process.argv.includes("--apply");

/** Nom sur l'affiche → pseudo de la fiche existante (null = nouveau joueur). */
const PLAYERS: Record<string, string | null> = {
  Khaos: "Khaos",
  Faozane: "xX_GhostRasta_Xx",
  Justin: "Marchandblanc",
  Adnane: null,
  Taakirou: "Takiru",
  Dani: "Danny",
  OG: null,
  Gaitan: null,
  Jordi: "Jordy10",
};

type Score = [a: string, b: string, sa: number, sb: number];

const POOLS: { name: string; matches: Score[]; standings: [name: string, bp: number, bc: number, pts: number][] }[] = [
  {
    name: "Poule A",
    matches: [
      ["Adnane", "Khaos", 1, 8],
      ["Faozane", "Justin", 7, 3],
      ["Taakirou", "Adnane", 3, 4],
      ["Khaos", "Faozane", 5, 4],
      ["Justin", "Taakirou", 4, 3],
      ["Adnane", "Faozane", 1, 7],
      ["Khaos", "Justin", 2, 2],
      ["Taakirou", "Faozane", 0, 7],
      ["Adnane", "Justin", 5, 8],
      ["Khaos", "Taakirou", 7, 2],
    ],
    standings: [
      ["Khaos", 22, 9, 10],
      ["Faozane", 25, 9, 9],
      ["Justin", 17, 17, 7],
      ["Adnane", 11, 26, 3],
      ["Taakirou", 8, 22, 0],
    ],
  },
  {
    name: "Poule B",
    matches: [
      ["Dani", "Jordi", 6, 4],
      ["Gaitan", "OG", 4, 3],
      ["Dani", "Gaitan", 8, 1],
      ["Jordi", "OG", 2, 6],
      ["Dani", "OG", 4, 6],
      ["Jordi", "Gaitan", 5, 5],
    ],
    standings: [
      ["Dani", 18, 11, 6],
      ["OG", 15, 10, 6],
      ["Gaitan", 10, 16, 4],
      ["Jordi", 11, 17, 1],
    ],
  },
];

const SEMIS: Score[] = [
  ["Khaos", "OG", 20, 10],
  ["Dani", "Faozane", 5, 8],
];
const FINAL: Score = ["Khaos", "Faozane", 0, 2]; // manches (BO3)
/** Places 1 à 4 : bracket. Places 5 à 9 : sortis en poules, départagés par leurs points de poule. */
const PLACES: Record<string, number> = {
  Faozane: 1, Khaos: 2, OG: 3, Dani: 4,
  Justin: 5, // 7 pts
  Gaitan: 6, // 4 pts
  Adnane: 7, // 3 pts
  Jordi: 8, // 1 pt
  Taakirou: 9, // 0 pt
};

/** Les classements recalculés doivent être ceux de l'affiche. */
function checkPools() {
  for (const pool of POOLS) {
    for (const [name, bp, bc, pts] of pool.standings) {
      let f = 0, a = 0, p = 0;
      for (const [x, y, sx, sy] of pool.matches) {
        if (x !== name && y !== name) continue;
        const [mine, other] = x === name ? [sx, sy] : [sy, sx];
        f += mine;
        a += other;
        p += mine > other ? 3 : mine === other ? 1 : 0;
      }
      if (f !== bp || a !== bc || p !== pts) throw new Error(`${pool.name}, ${name} : ${f}/${a}/${p} ≠ affiche ${bp}/${bc}/${pts}`);
    }
  }
}

/** Répartit les matchs d'une poule en tours où chacun joue une seule fois. */
function poolRounds(matches: Score[]): { m: Score; round: number }[] {
  const busy: Set<string>[] = [];
  return matches
    .map((m) => {
      let i = busy.findIndex((s) => !s.has(m[0]) && !s.has(m[1]));
      if (i < 0) i = busy.push(new Set()) - 1;
      busy[i].add(m[0]).add(m[1]);
      return { m, round: i + 1 };
    })
    .sort((a, b) => a.round - b.round);
}

/** Phases et matchs, `id` donnant l'identifiant du joueur à partir de son nom. */
function buildStages(id: (name: string) => string) {
  let matchNumber = 0;
  const toMatch = ([a, b, sa, sb]: Score, round: number, notes?: string) => ({
    matchNumber: ++matchNumber,
    round,
    status: "COMPLETED" as "COMPLETED" | "FORFEITED",
    notes,
    participants: [
      { playerId: id(a), slot: 1, score: sa as number | null, isWinner: sa === sb ? null : sa > sb, isForfeit: false },
      { playerId: id(b), slot: 2, score: sb as number | null, isWinner: sa === sb ? null : sb > sa, isForfeit: false },
    ],
  });
  return [
    ...POOLS.map((p) => ({
      name: p.name,
      format: "ROUND_ROBIN" as const,
      bestOf: 1,
      matches: poolRounds(p.matches).map(({ m, round }) => toMatch(m, round)),
    })),
    {
      name: "Phase finale",
      format: "SINGLE_ELIMINATION" as const,
      bestOf: 1,
      matches: [...SEMIS.map((m) => toMatch(m, 1)), toMatch(FINAL, 2, "Finale en BO3 (score en manches).")],
    },
    {
      name: "Match pour la 3e place",
      format: "SINGLE_ELIMINATION" as const,
      bestOf: 1,
      matches: [
        {
          matchNumber: ++matchNumber,
          round: 2,
          status: "FORFEITED" as const,
          notes: "Forfait de Danny.",
          participants: [
            { playerId: id("OG"), slot: 1, score: null, isWinner: true, isForfeit: false },
            { playerId: id("Dani"), slot: 2, score: null, isWinner: false, isForfeit: true },
          ],
        },
      ],
    },
  ].map((s, i) => ({ ...s, stageNumber: i + 1 }));
}

async function main() {
  console.log(`Base : ${new URL(process.env.DATABASE_URL!).hostname} — ${apply ? "ÉCRITURE" : "simulation"}`);
  checkPools();

  // Le bracket doit redonner le podium annoncé
  const computed = bracketPlacements(
    buildStages((n) => n).map((s) => ({
      ...s,
      matches: s.matches.map((m) => ({ ...m, participants: m.participants.map((p) => ({ ...p, teamId: null })) })),
    })),
  );
  if (!computed || computed.size !== 4 || [...computed].some(([n, place]) => PLACES[n] !== place)) {
    throw new Error("Le bracket ne redonne pas le classement final");
  }

  // Joueurs : les fiches attendues existent, les nouveaux noms sont libres
  const known = new Map<string, string>();
  for (const [name, pseudo] of Object.entries(PLAYERS)) {
    const alias = await db.playerAlias.findFirst({
      where: { pseudo: { equals: name, mode: "insensitive" } },
      select: { playerId: true, player: { select: { pseudo: true } } },
    });
    if (pseudo) {
      const player = await db.player.findUniqueOrThrow({ where: { pseudo }, select: { id: true } });
      if (alias && alias.playerId !== player.id) throw new Error(`${name} est déjà un pseudo de ${alias.player.pseudo}`);
      known.set(name, player.id);
    }
    console.log(`  ${name} → ${pseudo ?? (alias ? `fiche ${alias.player.pseudo}` : "nouveau joueur")}`);
  }

  for (const s of buildStages((n) => n)) {
    console.log(`${s.name} (${s.matches.length})`);
    for (const m of s.matches) {
      const [a, b] = m.participants;
      console.log(`  #${m.matchNumber} tour ${m.round} : ${a.playerId} ${a.score ?? "-"} – ${b.score ?? "forfait"} ${b.playerId}`);
    }
  }
  const existing = await db.tournament.findUnique({ where: { slug: SLUG }, select: { id: true } });
  if (existing) console.log("Le tournoi existe déjà : seuls placements, points et badges sont mis à jour.");
  if (!apply) return;

  const game = await db.game.findUniqueOrThrow({ where: { slug: "ea-sports-fc-27" }, select: { id: true } });
  const startDate = new Date("2026-12-27T12:00:00Z");

  const tournamentId =
    existing?.id ??
    (await db.$transaction(
      async (tx) => {
        const ids = new Map(known);
        for (const [name, pseudo] of Object.entries(PLAYERS)) {
          if (!pseudo) {
            const player = await tx.player.create({ data: { pseudo: name, name } });
            ids.set(name, player.id);
          }
          const alias = await tx.playerAlias.findUnique({ where: { pseudo: name } });
          if (!alias) await tx.playerAlias.create({ data: { pseudo: name, playerId: ids.get(name)! } });
        }
        const t = await tx.tournament.create({
          data: {
            slug: SLUG,
            name: "Tournoi FC 27 du Treize",
            description:
              "Tournoi EA Sports FC 27 joué au Treize, à Lomé. Deux poules (5 et 4 joueurs), " +
              "deux qualifiés par poule, puis demi-finales et finale en BO3. " +
              "3e place attribuée à OG sur forfait de Danny.",
            format: "MIXED",
            participantType: "SOLO",
            maxParticipants: Object.keys(PLAYERS).length,
            location: "Lomé, Togo",
            venue: "Le Treize",
            startDate,
            status: "COMPLETED",
            games: { create: { gameId: game.id } },
            participants: {
              create: Object.keys(PLAYERS).map((name) => ({
                playerId: ids.get(name)!,
                pseudoUsed: name,
                finalPlacement: PLACES[name],
                isConfirmed: true,
                isEliminated: PLACES[name] !== 1,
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
    ));
  if (existing) {
    await db.$transaction(
      Object.entries(PLACES).map(([pseudoUsed, finalPlacement]) =>
        db.tournamentParticipant.updateMany({ where: { tournamentId, pseudoUsed }, data: { finalPlacement } }),
      ),
    );
  }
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
