// ============================================================
// GAMEPEDIA TG — Import du « Tournoi FC 27 Loginet Rooftop »
//
// 24 octobre – 26 décembre 2026, Loginet Rooftop (Adidogomé, Lomé).
// Sources : affiches du tournoi (public/*_loginet*.jpeg), complétées par
// l'organisation. Tous les matchs sont en aller-retour : le score enregistré
// est le cumul, le détail des manches est dans les notes du match.
//
// Changements de joueurs : Zanetk (Stephy) → Marchandblanc,
// RMK (Kevine) → Jordy10. Virus = LordVirus, Dieu FIFA 1 = NON.
//
// Crée tout dans une seule transaction, après contrôle des poules et du
// classement déduit du bracket. Ne recrée rien si le tournoi existe déjà.
// Simulation par défaut ; ajouter --apply pour écrire :
//   node --env-file=.env.production.bak --import tsx prisma/import-tournoi-fc27-loginet-rooftop.ts [--apply]
// ============================================================

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { db } from "../lib/prisma";
import { bracketPlacements } from "../lib/final-placements";
import { attributeTournamentPoints } from "../lib/points";

const SLUG = "tournoi-fc27-loginet-rooftop";
const apply = process.argv.includes("--apply");

/** [nom dans le tournoi, fiche existante (null = nouveau joueur), place]. */
const PLAYERS: [name: string, pseudo: string | null, place: number][] = [
  ["Virus", "LordVirus", 1],
  ["Ragewin", "Ragewin", 2],
  ["Ken-Solo", null, 3],
  ["Khaos", "Khaos", 4],
  ["Le Kokou", "Le Kokou", 5],
  ["Kodjo7_", null, 5],
  ["Danger-Z", null, 5],
  ["Marchandblanc", "Marchandblanc", 5], // remplace Zanetk
  // Sortis en poules : points, puis différence de buts
  ["xX_GhostRasta_Xx", "xX_GhostRasta_Xx", 9], // 4 pts, +17
  ["KPATRI", "KPATRI", 10], // 3 pts, -3
  ["RMK", "Jordy10", 11], // 3 pts, -9
  ["Dieu FIFA 1", "NON", 12], // 3 pts, -30
  ["Moustik_27", null, 13], // 1 pt
  ["Habib-DR", null, 14], // 0 pt, -20
  ["XYZ Death", null, 15], // forfait, -20
  ["Yoan_Smith", null, 16], // forfait, -22
];

type M = {
  round: number;
  a: string;
  b: string;
  sa: number | null;
  sb: number | null;
  date?: string;
  notes?: string;
  /** Joueur forfait sur toute la rencontre. */
  forfeit?: string;
};
const m = (round: number, date: string | undefined, a: string, sa: number, sb: number, b: string, notes?: string): M =>
  ({ round, date, a, b, sa, sb, notes });
const ff = (round: number, a: string, b: string, forfeit: string, date?: string): M =>
  ({ round, date, a, b, sa: null, sb: null, forfeit, notes: `Forfait de ${forfeit}.` });

/** `stats` : [buts marqués, différence] des affiches (null = non affiché). */
const POOLS: { name: string; stats: Record<string, [number | null, number]>; matches: M[] }[] = [
  {
    name: "Poule A",
    stats: {}, // faussée par les forfaits
    matches: [
      m(1, "2026-10-24", "Le Kokou", 22, 2, "XYZ Death", "Aller 17-0, retour 5-2."),
      m(1, "2026-10-31", "Yoan_Smith", 0, 16, "Kodjo7_", "Aller 0-13, retour 0-3."),
      m(2, undefined, "Le Kokou", 10, 1, "Kodjo7_", "Aller 10-1, retour : forfait de Kodjo7_."),
      ff(3, "Le Kokou", "Yoan_Smith", "Yoan_Smith"),
      ff(3, "Kodjo7_", "XYZ Death", "XYZ Death"),
    ],
  },
  {
    name: "Poule B",
    stats: { Virus: [34, 7], xX_GhostRasta_Xx: [null, 17], Khaos: [35, 13], Moustik_27: [null, -37] },
    matches: [
      m(1, "2026-10-24", "Moustik_27", 3, 21, "xX_GhostRasta_Xx", "Aller 2-10, retour 1-11."),
      m(1, "2026-10-31", "Khaos", 4, 11, "Virus", "Aller 2-7, retour 2-4."),
      m(2, "2026-11-07", "Khaos", 24, 5, "Moustik_27"),
      m(2, "2026-11-14", "xX_GhostRasta_Xx", 9, 9, "Virus"),
      m(3, "2026-11-21", "Virus", 14, 14, "Moustik_27"),
      m(3, "2026-11-28", "Khaos", 7, 6, "xX_GhostRasta_Xx"),
    ],
  },
  {
    name: "Poule C",
    stats: { "Danger-Z": [null, 11], Marchandblanc: [null, 12], KPATRI: [null, -3], "Habib-DR": [null, -20] },
    matches: [
      m(1, "2026-10-24", "KPATRI", 13, 8, "Habib-DR", "Aller 6-3, retour 7-5."),
      m(1, "2026-10-31", "Danger-Z", 16, 10, "Marchandblanc", "Aller 6-10, retour 10-0."),
      m(2, "2026-11-07", "Danger-Z", 10, 8, "KPATRI"),
      m(2, "2026-11-14", "Habib-DR", 5, 17, "Marchandblanc"),
      m(3, "2026-11-21", "Marchandblanc", 14, 8, "KPATRI"),
      m(3, "2026-11-21", "Danger-Z", 3, 0, "Habib-DR"),
    ],
  },
  {
    name: "Poule D",
    stats: { Ragewin: [57, 37], "Ken-Solo": [31, 2], RMK: [null, -9], "Dieu FIFA 1": [null, -30] },
    matches: [
      m(1, "2026-10-24", "Dieu FIFA 1", 6, 5, "RMK", "Aller 4-4, retour 2-1."),
      m(1, "2026-10-31", "Ken-Solo", 8, 13, "Ragewin", "Aller 5-6, retour 3-7."),
      m(2, "2026-11-07", "Dieu FIFA 1", 6, 14, "Ken-Solo"),
      m(2, "2026-11-14", "RMK", 7, 16, "Ragewin"),
      m(3, "2026-11-21", "Ragewin", 28, 5, "Dieu FIFA 1"),
      m(3, "2026-11-28", "RMK", 10, 9, "Ken-Solo"),
    ],
  },
];

// Ordre du tableau : les quarts 1-2 mènent à la demi 1, les quarts 3-4 à la demi 2
const BRACKET: M[] = [
  ff(1, "Khaos", "Kodjo7_", "Kodjo7_", "2026-12-05"),
  m(1, "2026-12-12", "Ragewin", 13, 4, "Marchandblanc", "Aller 4-2, retour 9-2."),
  m(1, "2026-12-12", "Danger-Z", 2, 16, "Ken-Solo", "Aller 0-9, retour 2-7."),
  m(1, "2026-12-05", "Virus", 7, 3, "Le Kokou", "Aller 2-1, retour 5-2."),
  m(2, "2026-12-19", "Khaos", 5, 9, "Ragewin", "Aller 3-6, retour 2-3."),
  m(2, "2026-12-19", "Ken-Solo", 3, 13, "Virus", "Aller 2-7, retour 1-6."),
  m(3, "2026-12-26", "Ragewin", 8, 11, "Virus", "Aller 6-6, retour 2-5."),
];
const THIRD = m(3, "2026-12-26", "Khaos", 7, 10, "Ken-Solo", "Aller 3-6, retour 4-4.");

const DESCRIPTION =
  "Tournoi EA Sports FC 27 du Loginet Rooftop, avec une moto à gagner. Seize joueurs en quatre poules " +
  "(deux qualifiés par poule), puis quarts de finale, demi-finales, match pour la 3e place et finale. " +
  "Toutes les rencontres se jouent en aller-retour : les scores affichés sont les cumuls.";

function checkPools() {
  for (const pool of POOLS) {
    for (const [name, [goals, diff]] of Object.entries(pool.stats)) {
      let f = 0, c = 0;
      for (const x of pool.matches) {
        if (x.a === name) { f += x.sa!; c += x.sb!; }
        if (x.b === name) { f += x.sb!; c += x.sa!; }
      }
      if ((goals !== null && f !== goals) || f - c !== diff) {
        throw new Error(`${pool.name}, ${name} : ${f} buts, ${f - c} ≠ affiche ${goals}, ${diff}`);
      }
    }
  }
}

function buildStages(id: (name: string) => string) {
  let matchNumber = 0;
  const toMatch = (x: M) => {
    const winner = x.forfeit ? (x.forfeit === x.a ? x.b : x.a) : x.sa === x.sb ? null : x.sa! > x.sb! ? x.a : x.b;
    const side = (name: string, slot: number, score: number | null) =>
      ({ playerId: id(name), slot, score, isWinner: winner && winner === name, isForfeit: x.forfeit === name });
    const at = x.date ? new Date(`${x.date}T20:00:00Z`) : undefined;
    return {
      matchNumber: ++matchNumber,
      round: x.round,
      status: x.forfeit ? ("FORFEITED" as const) : ("COMPLETED" as const),
      scheduledAt: at,
      notes: x.notes,
      participants: [side(x.a, 1, x.sa), side(x.b, 2, x.sb)].map((p) => ({ ...p, isWinner: winner ? !!p.isWinner : null })),
    };
  };
  return [
    ...POOLS.map((p) => ({ name: p.name, format: "ROUND_ROBIN" as const, matches: p.matches.map(toMatch) })),
    { name: "Phase finale", format: "SINGLE_ELIMINATION" as const, matches: BRACKET.map(toMatch) },
    { name: "Match pour la 3e place", format: "SINGLE_ELIMINATION" as const, matches: [toMatch(THIRD)] },
  ].map((s, i) => ({ ...s, stageNumber: i + 1, bestOf: 1 }));
}

async function main() {
  console.log(`Base : ${new URL(process.env.DATABASE_URL!).hostname} — ${apply ? "ÉCRITURE" : "simulation"}`);
  checkPools();

  const placeOf = new Map(PLAYERS.map(([name, , place]) => [name, place]));
  const preview = buildStages((name) => {
    if (!placeOf.has(name)) throw new Error(`Joueur non inscrit : ${name}`);
    return name;
  });
  const computed = bracketPlacements(
    preview.map((s) => ({
      ...s,
      matches: s.matches.map((x) => ({ ...x, participants: x.participants.map((p) => ({ ...p, teamId: null })) })),
    })),
  );
  if (!computed || computed.size !== 8 || [...computed].some(([n, place]) => placeOf.get(n) !== place)) {
    throw new Error("Le bracket ne redonne pas le classement final");
  }

  const [aliases, players, game, existing] = await Promise.all([
    db.playerAlias.findMany({ select: { pseudo: true, playerId: true, player: { select: { pseudo: true } } } }),
    db.player.findMany({ select: { id: true, pseudo: true } }),
    db.game.findUniqueOrThrow({ where: { slug: "ea-sports-fc-27" }, select: { id: true } }),
    db.tournament.findUnique({ where: { slug: SLUG }, select: { id: true } }),
  ]);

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
  for (const s of preview) {
    console.log(`${s.stageNumber}. ${s.name} (${s.matches.length})`);
    for (const { participants: [a, b], notes } of s.matches) {
      console.log(`     ${a.playerId} ${a.score ?? "-"} – ${b.score ?? "-"} ${b.playerId}${notes ? `  (${notes})` : ""}`);
    }
  }
  if (existing) {
    console.log("Le tournoi existe déjà : rien à faire.");
    return;
  }
  if (!apply) return;

  const startDate = new Date("2026-10-24T20:00:00Z");
  const tournamentId = await db.$transaction(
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
          name: "Tournoi FC 27 Loginet Rooftop",
          description: DESCRIPTION,
          format: "MIXED",
          participantType: "SOLO",
          maxParticipants: PLAYERS.length,
          location: "Lomé, Togo",
          venue: "Loginet Rooftop, Adidogomé Apédokoè",
          startDate,
          endDate: new Date("2026-12-26T21:00:00Z"),
          status: "COMPLETED",
          organizerName: "Loginet Rooftop",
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
            startDate: matches[0].scheduledAt ?? startDate,
            matches: { create: matches.map(({ participants, ...x }) => ({ ...x, participants: { create: participants } })) },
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
