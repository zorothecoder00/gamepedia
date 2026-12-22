import Link from "next/link";

// ============================================================
// Affichage des phases d'un tournoi (données de
// /api/tournaments/[slug]/bracket) :
// - phase ROUND_ROBIN → classement calculé + matchs par tour ;
// - élimination simple → une colonne par round ;
// - double élimination → tableau winner (rounds > 0) puis
//   tableau loser (rounds < 0, convention Challonge).
// ============================================================

export interface BracketParticipant {
  id: string;
  /** Place dans le match : 1 = haut, 2 = bas */
  slot?: number | null;
  score?: number | null;
  isWinner?: boolean | null;
  team?: { name: string; tag: string } | null;
  player?: { pseudo: string } | null;
  /** Pseudo porté dans ce tournoi, affiché à la place du pseudo principal */
  pseudoUsed?: string | null;
}
export interface BracketMatch {
  id: string;
  matchNumber?: number | null;
  round?: number | null;
  status?: string;
  participants: BracketParticipant[];
}
export interface BracketStage {
  id: string;
  name: string;
  stageNumber: number;
  format: string;
  matches: BracketMatch[];
}

export const nameOf = (p?: BracketParticipant) =>
  p?.team?.name ?? p?.pseudoUsed ?? p?.player?.pseudo ?? "TBD";

function Name({ p, className }: { p?: BracketParticipant; className: string }) {
  if (p?.player && !p.team) {
    return (
      <Link
        href={`/players/${encodeURIComponent(p.player.pseudo)}`}
        className={`${className} no-underline hover:underline`}
      >
        {nameOf(p)}
      </Link>
    );
  }
  return <span className={className}>{nameOf(p)}</span>;
}

function Slot({ p }: { p?: BracketParticipant }) {
  const win = p?.isWinner === true;
  return (
    <div className={`px-3 py-1.5 flex justify-between items-center gap-3 ${win ? "bg-[rgba(0,230,118,0.08)]" : ""}`}>
      <Name
        p={p}
        className={`text-[0.82rem] truncate ${win ? "text-[var(--accent-green)] font-bold" : "text-[var(--text-secondary)]"}`}
      />
      <span className={`font-bold text-sm shrink-0 ${win ? "text-[var(--accent-green)]" : "text-[var(--text-muted)]"}`}>
        {p?.score ?? "—"}
      </span>
    </div>
  );
}

function MatchCard({ match }: { match: BracketMatch }) {
  // Un seul qualifié connu : le garder à sa place, l'adversaire reste "TBD"
  const [a, b] = match.participants;
  const [p1, p2] = !b && a?.slot === 2 ? [undefined, a] : [a, b];
  return (
    <div className="relative w-[230px] bg-[var(--bg-card)] border border-[var(--border)] rounded-lg overflow-hidden shadow-sm">
      {match.matchNumber ? (
        <span className="absolute -left-px top-1/2 -translate-y-1/2 text-[0.6rem] text-[var(--text-muted)] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-r px-1">
          {match.matchNumber}
        </span>
      ) : null}
      <div className="pl-3">
        <Slot p={p1} />
        <div className="border-t border-[var(--border)]" />
        <Slot p={p2} />
      </div>
    </div>
  );
}

// ── Élimination ───────────────────────────────────────────────

function eliminationLabel(round: number, maxRound: number, double: boolean, losers: boolean): string {
  const fromEnd = maxRound - round;
  if (losers) return fromEnd === 0 ? "Finale loser" : `Loser — tour ${round}`;
  if (double) {
    if (fromEnd === 0) return "Grande finale";
    if (fromEnd === 1) return "Finale winner";
    if (fromEnd === 2) return "Demi-finales winner";
    return `Winner — tour ${round}`;
  }
  return ["Finale", "Demi-finales", "Quarts de finale", "8es de finale"][fromEnd] ?? `Tour ${round}`;
}

function RoundColumns({ matches, double, losers }: { matches: BracketMatch[]; double: boolean; losers: boolean }) {
  const byRound = new Map<number, BracketMatch[]>();
  for (const m of matches) {
    const r = Math.abs(m.round ?? 1);
    byRound.set(r, [...(byRound.get(r) ?? []), m]);
  }
  const rounds = [...byRound.keys()].sort((a, b) => a - b);
  const maxRound = rounds[rounds.length - 1];
  const showLabels = rounds.length > 1 || double;

  return (
    <div className="flex gap-6 items-stretch min-w-max">
      {rounds.map((r) => (
        <div key={r} className="flex flex-col">
          {showLabels && (
            <div className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-3 text-center">
              {eliminationLabel(r, maxRound, double, losers)}
            </div>
          )}
          <div className="flex flex-col justify-around gap-4 flex-1">
            {byRound.get(r)!.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EliminationStage({ stage }: { stage: BracketStage }) {
  const double = stage.format === "DOUBLE_ELIMINATION";
  if (!double) return <RoundColumns matches={stage.matches} double={false} losers={false} />;

  const winners = stage.matches.filter((m) => (m.round ?? 1) > 0);
  const losers = stage.matches.filter((m) => (m.round ?? 1) < 0);
  return (
    <div className="flex flex-col gap-8">
      <div>
        <div className="text-[0.75rem] font-bold text-[var(--accent-green)] mb-3">Tableau winner</div>
        <RoundColumns matches={winners} double losers={false} />
      </div>
      {losers.length > 0 && (
        <div>
          <div className="text-[0.75rem] font-bold text-[var(--accent-red)] mb-3">Tableau loser</div>
          <RoundColumns matches={losers} double losers />
        </div>
      )}
    </div>
  );
}

// ── Poules / championnat ─────────────────────────────────────

interface Row {
  key: string;
  p: BracketParticipant;
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

/** Classement d'une poule : victoire 3 pts, nul 1 pt (calculé, pas celui de Challonge). */
function standings(matches: BracketMatch[]): Row[] {
  const rows = new Map<string, Row>();
  const row = (p: BracketParticipant) => {
    const key = p.team?.name ?? p.player?.pseudo ?? "TBD";
    if (!rows.has(key)) rows.set(key, { key, p, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
    return rows.get(key)!;
  };
  for (const m of matches) {
    const [a, b] = m.participants;
    if (!a || !b) continue;
    const ra = row(a);
    const rb = row(b);
    if (a.score == null || b.score == null) continue;
    for (const [r, me, them] of [[ra, a, b], [rb, b, a]] as const) {
      r.played++;
      r.gf += me.score!;
      r.ga += them.score!;
      const won = me.isWinner === true || (me.isWinner == null && them.isWinner == null && me.score! > them.score!);
      const lost = them.isWinner === true || (me.isWinner == null && them.isWinner == null && me.score! < them.score!);
      if (won) { r.w++; r.pts += 3; }
      else if (lost) r.l++;
      else { r.d++; r.pts += 1; }
    }
  }
  return [...rows.values()].sort(
    (x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || nameOf(x.p).localeCompare(nameOf(y.p)),
  );
}

function RoundRobinStage({ stage }: { stage: BracketStage }) {
  const rows = standings(stage.matches);
  const byRound = new Map<number, BracketMatch[]>();
  for (const m of stage.matches) byRound.set(m.round ?? 1, [...(byRound.get(m.round ?? 1) ?? []), m]);
  const rounds = [...byRound.keys()].sort((a, b) => a - b);

  return (
    <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-lg overflow-hidden">
      <table className="w-full text-[0.8rem]">
        <thead>
          <tr className="text-[var(--text-muted)] text-[0.68rem] uppercase tracking-wide bg-[var(--bg-secondary)]">
            <th className="text-left px-3 py-2 font-semibold">#</th>
            <th className="text-left px-2 py-2 font-semibold">Joueur</th>
            {["J", "V", "N", "D", "Diff", "Pts"].map((h) => (
              <th key={h} className="px-1.5 py-2 font-semibold text-center">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className="border-t border-[var(--border)]">
              <td className="px-3 py-1.5 text-[var(--text-muted)]">{i + 1}</td>
              <td className="px-2 py-1.5">
                <Name p={r.p} className="text-[var(--text-primary)] font-medium" />
              </td>
              <td className="text-center text-[var(--text-muted)]">{r.played}</td>
              <td className="text-center text-[var(--text-secondary)]">{r.w}</td>
              <td className="text-center text-[var(--text-secondary)]">{r.d}</td>
              <td className="text-center text-[var(--text-secondary)]">{r.l}</td>
              <td className="text-center text-[var(--text-secondary)]">
                {r.gf - r.ga > 0 ? `+${r.gf - r.ga}` : r.gf - r.ga}
              </td>
              <td className="text-center font-bold text-[var(--accent-green)]">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="border-t border-[var(--border)]">
        <summary className="px-3 py-2 text-[0.75rem] text-[var(--text-muted)] cursor-pointer hover:text-[var(--text-secondary)]">
          Voir les {stage.matches.length} matchs
        </summary>
        <div className="px-3 pb-3 flex flex-col gap-3">
          {rounds.map((r) => (
            <div key={r}>
              <div className="text-[0.65rem] uppercase tracking-wide text-[var(--text-muted)] mb-1">Tour {r}</div>
              {byRound.get(r)!.map((m) => {
                const [a, b] = m.participants;
                return (
                  <div key={m.id} className="flex items-center gap-2 py-0.5 text-[0.8rem]">
                    <Name
                      p={a}
                      className={`flex-1 text-right truncate ${a?.isWinner ? "font-bold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
                    />
                    <span className="font-bold text-[var(--text-primary)] bg-[var(--bg-primary)] px-2 rounded whitespace-nowrap">
                      {a?.score ?? "—"} – {b?.score ?? "—"}
                    </span>
                    <Name
                      p={b}
                      className={`flex-1 truncate ${b?.isWinner ? "font-bold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

// ── Liste des résultats ───────────────────────────────────────

const isGroupStage = (s: BracketStage) => s.format === "ROUND_ROBIN" || s.format === "SWISS";

/** Nom du tour d'un match, ex. "Finale", "Loser — tour 2", "Tour 3". */
export function roundLabel(stage: BracketStage, match: BracketMatch): string {
  const round = match.round ?? 1;
  if (isGroupStage(stage)) return `Tour ${round}`;
  const losers = round < 0;
  const sameSide = stage.matches.filter((m) => ((m.round ?? 1) < 0) === losers);
  const rounds = new Set(sameSide.map((m) => Math.abs(m.round ?? 1)));
  if (rounds.size === 1 && !losers && stage.format !== "DOUBLE_ELIMINATION") return "";
  const maxRound = Math.max(...rounds);
  return eliminationLabel(Math.abs(round), maxRound, stage.format === "DOUBLE_ELIMINATION", losers);
}

/**
 * Matchs du plus décisif au moins décisif, pour la liste des résultats :
 * 1. élimination simple : par distance à la finale, toutes phases
 *    confondues (le match pour la 3e place suit donc la finale) ;
 * 2. double élimination : numéros de match décroissants (Challonge
 *    numérote dans l'ordre du tournoi : grande finale en haut) ;
 * 3. poules : en remontant les tours.
 */
export function resultsOrder(stages: BracketStage[]): { stage: BracketStage; match: BracketMatch }[] {
  type Item = { stage: BracketStage; match: BracketMatch };
  const byNumberDesc = (a: Item, b: Item) =>
    (b.match.matchNumber ?? 0) - (a.match.matchNumber ?? 0) ||
    Math.abs(b.match.round ?? 0) - Math.abs(a.match.round ?? 0);
  const items = (list: BracketStage[]) => list.flatMap((stage) => stage.matches.map((match) => ({ stage, match })));

  const single = stages.filter((s) => !isGroupStage(s) && s.format !== "DOUBLE_ELIMINATION");
  const maxRound = new Map(single.map((s) => [s.id, Math.max(...s.matches.map((m) => m.round ?? 1))]));
  const fromEnd = (i: Item) => maxRound.get(i.stage.id)! - (i.match.round ?? 1);
  const singleItems = items(single).sort(
    (a, b) => fromEnd(a) - fromEnd(b) || a.stage.stageNumber - b.stage.stageNumber || byNumberDesc(a, b),
  );

  const doubleItems = stages
    .filter((s) => s.format === "DOUBLE_ELIMINATION")
    .flatMap((s) => items([s]).sort(byNumberDesc));
  const groupItems = stages.filter(isGroupStage).flatMap((s) => items([s]).sort(byNumberDesc));

  return [...doubleItems, ...singleItems, ...groupItems];
}

// ── Vue complète ──────────────────────────────────────────────

export default function BracketView({ stages }: { stages: BracketStage[] }) {
  const visible = stages.filter((s) => s.matches.length > 0);
  const groups = visible.filter(isGroupStage);
  const brackets = visible.filter((s) => !groups.includes(s));

  return (
    <div className="flex flex-col gap-10">
      {groups.length > 0 && (
        <div className={`grid gap-5 ${groups.length > 1 ? "md:grid-cols-2" : ""}`}>
          {groups.map((s) => (
            <div key={s.id}>
              <h3 className="text-[0.8rem] font-bold uppercase tracking-wide text-[var(--text-muted)] mb-2.5">{s.name}</h3>
              <RoundRobinStage stage={s} />
            </div>
          ))}
        </div>
      )}
      {brackets.map((s) => (
        <div key={s.id}>
          <h3 className="text-[0.8rem] font-bold uppercase tracking-wide text-[var(--text-muted)] mb-4">{s.name}</h3>
          <div className="overflow-x-auto pb-3">
            <EliminationStage stage={s} />
          </div>
        </div>
      ))}
    </div>
  );
}
