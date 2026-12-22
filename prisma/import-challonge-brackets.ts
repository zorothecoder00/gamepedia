// ============================================================
// GAMEPEDIA TG — Import des brackets (phases + matchs) Challonge
//
// Source : les pages Challonge sauvegardées dans public/<slug>.htm
// (tirets du slug remplacés par des "_"). Deux formats existent :
// - l'ancienne page, qui embarque tout le bracket en JSON
//   (window._initialStoreState['TournamentStore']) : phase finale
//   ET groupes, avec scores et vainqueurs ;
// - la nouvelle page (rendu SVG), qui ne contient que la phase
//   affichée : on lit chaque match dans le SVG (colonne = round,
//   classe "-winner" = vainqueur, match isolé sous la finale =
//   match pour la 3e place).
//
// Joueurs : chaque nom Challonge est rattaché au participant du
// tournoi via son pseudoUsed, puis via les alias du joueur (à la
// casse/aux accents près). Si un nom reste inconnu, le tournoi est
// ignoré (rien n'est écrit) et le nom est signalé.
//
// Idempotent : les phases existantes du tournoi sont supprimées
// (cascade sur les matchs) puis recréées.
//
// Lancer avec : npx tsx prisma/import-challonge-brackets.ts [slug...] [--dry-run]
// ============================================================

import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../lib/prisma";
import type { MatchStatus, TournamentFormat } from "@prisma/client";

type Side = { name: string; score: number | null; winner: boolean | null };
type Source = { match: number; loser: boolean } | null;
type CMatch = {
  round: number;
  identifier: number;
  p1: Side | null;
  p2: Side | null;
  /** Match dont chaque place accueille le vainqueur (ou le perdant) */
  sources: [Source, Source];
  status: MatchStatus;
  startedAt: Date | null;
  forfeited: boolean;
};
type CStage = { name: string; format: TournamentFormat; bestOf: number; matches: CMatch[] };

// ── Parsing ───────────────────────────────────────────────────

const FORMATS: Record<string, TournamentFormat> = {
  "single elimination": "SINGLE_ELIMINATION",
  "double elimination": "DOUBLE_ELIMINATION",
  "round robin": "ROUND_ROBIN",
  swiss: "SWISS",
};

const STATUSES: Record<string, MatchStatus> = {
  complete: "COMPLETED",
  underway: "ONGOING",
  open: "SCHEDULED",
  pending: "SCHEDULED",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromStoreMatch(m: any): CMatch {
  const side = (p: any, i: number): Side | null =>
    p
      ? {
          name: String(p.display_name).trim(),
          score: Array.isArray(m.scores) && m.scores.length > i ? m.scores[i] : null,
          winner: m.winner_id == null ? null : m.winner_id === p.id,
        }
      : null;
  // Grande finale rejouée : ses deux joueurs viennent du même match, dont le
  // vainqueur et le perdant n'avancent pas forcément → pas de lien.
  const replay = m.player1_prereq_identifier === m.player2_prereq_identifier;
  const from = (prereq: number | null, isLoser: boolean): Source =>
    replay || prereq == null ? null : { match: prereq, loser: isLoser };
  return {
    sources: [
      from(m.player1_prereq_identifier, m.player1_is_prereq_match_loser),
      from(m.player2_prereq_identifier, m.player2_is_prereq_match_loser),
    ],
    round: m.round,
    identifier: m.identifier,
    p1: side(m.player1, 0),
    p2: side(m.player2, 1),
    status: STATUSES[m.state] ?? "SCHEDULED",
    startedAt: m.underway_at ? new Date(m.underway_at) : null,
    forfeited: Boolean(m.forfeited),
  };
}

function storeStage(store: any, name: string): CStage {
  const type = store.tournament.tournament_type as string;
  const format = FORMATS[type];
  if (!format) throw new Error(`Format Challonge inconnu : ${type}`);
  const matches = Object.values(store.matches_by_round ?? {}).flat().map(fromStoreMatch);
  if (store.third_place_match) matches.push(fromStoreMatch(store.third_place_match));
  return { name, format, bestOf: store.rounds?.[0]?.best_of ?? 1, matches };
}

/** Ancienne page : JSON complet (groupes + phase finale). */
function parseStorePage(html: string): CStage[] | null {
  const m = html.match(/_initialStoreState\['TournamentStore'\] = (\{[\s\S]*?\});\s*window\._initialStoreState/);
  if (!m) return null;
  const store = JSON.parse(m[1]);
  const groups: any[] = store.groups ?? [];
  const stages = groups.map((g) => storeStage(g, g.name));
  const type = store.tournament.tournament_type as string;
  const mainName = groups.length
    ? "Phase finale"
    : type === "round robin"
      ? "Championnat"
      : "Bracket";
  stages.push(storeStage(store, mainName));
  return stages;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'");
}

/** Nouvelle page : bracket d'élimination simple rendu en SVG. */
function parseSvgPage(html: string): CStage[] | null {
  const re = /<g transform="translate\(([\d.]+) ([\d.]+)\)" class="match ([^"]*)" data-identifier="(\d+)" data-match-id="\d+">/g;
  const heads = [...html.matchAll(re)];
  if (heads.length === 0) return null;

  const raw = heads.map((h, i) => {
    const body = html.slice(h.index!, heads[i + 1]?.index ?? html.length);
    const players = [...body.matchAll(/<svg [^>]*class="match--player"[^>]*>([\s\S]*?)<\/svg>/g)].map((p) => {
      // Espace obligatoire après le nom de classe : écarte
      // "match--player-score-background" et consorts.
      const name = p[1].match(/class="match--player-name( [^"]*)?">([^<]*)</);
      const score = p[1].match(/class="match--player-score( [^"]*)?">([^<]*)</);
      if (!name || !name[2].trim()) return null;
      const n = Number(score?.[2]);
      return {
        name: decodeEntities(name[2].trim()),
        score: score && score[2].trim() !== "" && Number.isFinite(n) ? n : null,
        winner: /-winner/.test(score?.[1] ?? "") || /-winner/.test(name[1] ?? ""),
      };
    });
    return { x: Number(h[1]), y: Number(h[2]), cls: h[3], identifier: Number(h[4]), players };
  });

  // Une colonne (abscisse) = un round. Le match pour la 3e place est
  // dessiné dans la dernière colonne, sous la finale.
  const xs = [...new Set(raw.map((r) => r.x))].sort((a, b) => a - b);
  const lastX = xs[xs.length - 1];
  const lastCol = raw.filter((r) => r.x === lastX).sort((a, b) => a.y - b.y);
  const third = lastCol.length > 1 ? lastCol[lastCol.length - 1] : null;

  const toMatch = (r: (typeof raw)[number]): CMatch => {
    const decided = r.players.some((p) => p?.winner);
    const side = (p: (typeof r.players)[number]): Side | null =>
      p ? { name: p.name, score: p.score, winner: decided ? p.winner : null } : null;
    return {
      sources: [null, null], // absent du SVG : déduit de la position (lib/bracket-advance)
      round: xs.indexOf(r.x) + 1,
      identifier: r.identifier,
      p1: side(r.players[0] ?? null),
      p2: side(r.players[1] ?? null),
      status: /-complete/.test(r.cls) ? "COMPLETED" : /-underway/.test(r.cls) ? "ONGOING" : "SCHEDULED",
      startedAt: null,
      forfeited: false,
    };
  };

  const stages: CStage[] = [
    {
      name: "Phase finale",
      format: "SINGLE_ELIMINATION",
      bestOf: 1,
      matches: raw.filter((r) => r !== third).map(toMatch),
    },
  ];
  if (third) {
    stages.push({ name: "Match pour la 3e place", format: "SINGLE_ELIMINATION", bestOf: 1, matches: [toMatch(third)] });
  }
  return stages;
}

// ── Résolution des joueurs ────────────────────────────────────

/** Clé de comparaison : minuscules, sans accents ni ponctuation/espaces. */
function pseudoKey(pseudo: string): string {
  return pseudo
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function playerResolver(tournamentId: string) {
  const parts = await db.tournamentParticipant.findMany({
    where: { tournamentId, playerId: { not: null } },
    select: { playerId: true, pseudoUsed: true, player: { select: { pseudo: true, aliases: { select: { pseudo: true } } } } },
  });
  const exact = new Map<string, string>();
  const byKey = new Map<string, Set<string>>();
  const addKey = (pseudo: string, playerId: string) => {
    const k = pseudoKey(pseudo);
    if (!byKey.has(k)) byKey.set(k, new Set());
    byKey.get(k)!.add(playerId);
  };
  for (const p of parts) {
    const id = p.playerId!;
    if (p.pseudoUsed) exact.set(p.pseudoUsed, id);
    for (const ps of [p.pseudoUsed, p.player?.pseudo, ...(p.player?.aliases.map((a) => a.pseudo) ?? [])]) {
      if (ps) addKey(ps, id);
    }
  }
  return (name: string): string | null => {
    const e = exact.get(name);
    if (e) return e;
    const ids = byKey.get(pseudoKey(name));
    return ids && ids.size === 1 ? [...ids][0] : null;
  };
}

// ── Import ────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const only = args.filter((a) => !a.startsWith("--"));

  const tournaments = await db.tournament.findMany({
    where: { challongeUrl: { contains: "challonge.com" }, ...(only.length ? { slug: { in: only } } : {}) },
    select: { id: true, slug: true, name: true, startDate: true },
    orderBy: { startDate: "asc" },
  });

  for (const t of tournaments) {
    const file = join(process.cwd(), "public", `${t.slug.replace(/-/g, "_")}.htm`);
    if (!existsSync(file)) {
      console.warn(`⚠ ${t.name} : page Challonge absente (${file})`);
      continue;
    }
    const html = readFileSync(file, "utf-8");
    const stages = parseStorePage(html) ?? parseSvgPage(html);
    if (!stages) {
      console.warn(`⚠ ${t.name} : aucun bracket trouvé dans la page`);
      continue;
    }

    const resolve = await playerResolver(t.id);
    const unknown = new Set<string>();
    for (const m of stages.flatMap((s) => s.matches)) {
      for (const p of [m.p1, m.p2]) if (p && !resolve(p.name)) unknown.add(p.name);
    }
    if (unknown.size) {
      console.error(`✗ ${t.name} : joueurs introuvables → ${[...unknown].join(", ")} (tournoi ignoré)`);
      continue;
    }

    const summary = stages.map((s) => `${s.name} (${s.matches.length})`).join(", ");
    if (dryRun) {
      console.log(`· ${t.name} : ${summary}`);
      continue;
    }

    await db.tournamentStage.deleteMany({ where: { tournamentId: t.id } });
    for (const [i, s] of stages.entries()) {
      const matches = [...s.matches].sort((a, b) => a.identifier - b.identifier);
      const stage = await db.tournamentStage.create({
        include: { matches: { select: { id: true, matchNumber: true } } },
        data: {
          tournamentId: t.id,
          name: s.name,
          stageNumber: i + 1,
          format: s.format,
          bestOf: s.bestOf,
          startDate: t.startDate,
          matches: {
            create: matches.map((m) => ({
              matchNumber: m.identifier,
              round: m.round,
              status: m.status,
              startedAt: m.startedAt,
              scheduledAt: m.startedAt,
              endedAt: m.status === "COMPLETED" ? m.startedAt : null,
              participants: {
                create: [m.p1, m.p2]
                  .map((p, idx) => ({ p, slot: idx + 1 }))
                  .filter((x): x is { p: Side; slot: number } => x.p !== null)
                  .map(({ p, slot }) => ({
                    playerId: resolve(p.name)!,
                    slot,
                    score: p.score,
                    isWinner: p.winner,
                    isForfeit: m.forfeited && p.winner === false,
                  })),
              },
            })),
          },
        },
      });

      // Relie chaque match à ceux que rejoignent son vainqueur et son perdant
      const idOf = new Map(stage.matches.map((m) => [m.matchNumber, m.id]));
      for (const m of matches) {
        for (const [idx, source] of m.sources.entries()) {
          const sourceId = source ? idOf.get(source.match) : undefined;
          if (!source || !sourceId) continue;
          const nextId = idOf.get(m.identifier)!;
          await db.match.update({
            where: { id: sourceId },
            data: source.loser
              ? { loserNextMatchId: nextId, loserNextMatchSlot: idx + 1 }
              : { nextMatchId: nextId, nextMatchSlot: idx + 1 },
          });
        }
      }
    }
    console.log(`✓ ${t.name} : ${summary}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
