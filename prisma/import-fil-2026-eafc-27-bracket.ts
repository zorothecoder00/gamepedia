// ============================================================
// GAMEPEDIA TG — Matchs du tournoi "FIL 2026 EAFC 27"
//
// Complète import-fil-2026-eafc-27.ts (participants et classement) avec
// les poules, la phase finale et le match pour la 3e place, depuis les
// données Miabe Esport : prisma/data/fil-2026-eafc-27.json.
//
// Ne fait rien si le tournoi a déjà des phases. Tout est créé dans une
// seule transaction, après contrôle du classement déduit des matchs.
//
// Lancer avec : npx tsx prisma/import-fil-2026-eafc-27-bracket.ts [--dry-run]
// ============================================================

import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../lib/prisma";
import { bracketPlacements } from "../lib/final-placements";

type MMatch = { aName: string; bName: string; aId: string; bId: string; winnerId: string; sa: number; sb: number };
type State = {
  pools: { name: string; order: { id: string }[]; rrmatches: MMatch[] }[];
  finals: { rounds: { label: string; matches: MMatch[] }[]; thirdPlace: MMatch };
};

const state: State = JSON.parse(
  readFileSync(join(process.cwd(), "prisma", "data", "fil-2026-eafc-27.json"), "utf-8"),
);

/** Répartit les matchs d'une poule en tours où chacun joue une seule fois. */
function poolRounds(matches: MMatch[]): { m: MMatch; round: number }[] {
  const busy: Set<string>[] = [];
  return matches.map((m) => {
    let i = busy.findIndex((ids) => !ids.has(m.aId) && !ids.has(m.bId));
    if (i < 0) i = busy.push(new Set()) - 1;
    busy[i].add(m.aId).add(m.bId);
    return { m, round: i + 1 };
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const tournament = await db.tournament.findUniqueOrThrow({
    where: { slug: "fil-2026-eafc-27" },
    select: {
      id: true,
      startDate: true,
      _count: { select: { stages: true } },
      participants: { select: { playerId: true, pseudoUsed: true, finalPlacement: true } },
    },
  });
  if (tournament._count.stages > 0) {
    console.log("Le tournoi a déjà des phases : rien à faire.");
    return;
  }

  const playerOf = (name: string) => {
    const p = tournament.participants.find((x) => x.pseudoUsed === name);
    if (!p?.playerId) throw new Error(`Participant introuvable : ${name}`);
    return p.playerId;
  };
  let matchNumber = 0;
  const toMatch = (m: MMatch, round: number) => {
    const decided = m.winnerId === m.aId || m.winnerId === m.bId; // "__draw__" = nul
    return {
      matchNumber: ++matchNumber,
      round,
      status: "COMPLETED" as const,
      participants: [
        { playerId: playerOf(m.aName), slot: 1, score: m.sa, isWinner: decided ? m.winnerId === m.aId : false },
        { playerId: playerOf(m.bName), slot: 2, score: m.sb, isWinner: decided ? m.winnerId === m.bId : false },
      ],
    };
  };

  const stages = [
    ...state.pools.map((pool) => ({
      name: pool.name,
      format: "ROUND_ROBIN" as const,
      bestOf: 1,
      matches: poolRounds(pool.rrmatches)
        .sort((a, b) => a.round - b.round)
        .map(({ m, round }) => toMatch(m, round)),
    })),
    {
      name: "Phase finale",
      format: "SINGLE_ELIMINATION" as const,
      bestOf: 3,
      matches: state.finals.rounds.flatMap((r, i) => r.matches.map((m) => toMatch(m, i + 1))),
    },
    {
      name: "Match pour la 3e place",
      format: "SINGLE_ELIMINATION" as const,
      bestOf: 3,
      matches: [toMatch(state.finals.thirdPlace, state.finals.rounds.length)],
    },
  ].map((s, i) => ({ ...s, stageNumber: i + 1 }));

  // Le bracket doit redonner le classement déjà enregistré
  const computed = bracketPlacements(
    stages.map((s) => ({
      ...s,
      matches: s.matches.map((m) => ({ ...m, participants: m.participants.map((p) => ({ ...p, teamId: null })) })),
    })),
  );
  if (!computed) throw new Error("Bracket incomplet ou incohérent");
  for (const [playerId, place] of computed) {
    const p = tournament.participants.find((x) => x.playerId === playerId)!;
    if (p.finalPlacement !== place) throw new Error(`${p.pseudoUsed} : place ${p.finalPlacement} en base, ${place} d'après les matchs`);
  }

  const nameOf = (id: string) => tournament.participants.find((p) => p.playerId === id)!.pseudoUsed;
  for (const s of stages) {
    console.log(`${s.name} (${s.matches.length})`);
    for (const m of s.matches) {
      const [a, b] = m.participants;
      console.log(`  #${m.matchNumber} tour ${m.round} : ${nameOf(a.playerId)} ${a.score} – ${b.score} ${nameOf(b.playerId)}`);
    }
  }
  if (dryRun) return;

  await db.$transaction(
    async (tx) => {
      for (const { matches, ...stage } of stages) {
        await tx.tournamentStage.create({
          data: {
            ...stage,
            tournamentId: tournament.id,
            startDate: tournament.startDate,
            matches: { create: matches.map(({ participants, ...m }) => ({ ...m, participants: { create: participants } })) },
          },
        });
      }
    },
    { timeout: 45_000 }, // base distante : le délai par défaut (5 s) ne suffit pas
  );
  console.log("✓ Phases et matchs importés");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
