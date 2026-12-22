"use client";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import type { GeneralRankingEntry } from "@/lib/general-ranking";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Top 5 du classement général FIFA / EA FC, en tête de /rankings. */
export default function GeneralRankingCard() {
  const { data: entries } = useApi<GeneralRankingEntry[]>("/api/rankings/general?limit=5");
  if (!entries || entries.length === 0) return null;

  return (
    <section className="mb-8 rounded-xl overflow-hidden bg-[var(--bg-card)] border border-[rgba(255,204,0,0.35)]">
      <div className="px-5 py-4 flex items-center justify-between gap-4 flex-wrap border-b border-[rgba(255,204,0,0.25)] bg-[linear-gradient(135deg,rgba(255,204,0,0.12),transparent)]">
        <div>
          <h2 className="font-black text-[1.1rem] text-[var(--text-primary)]">🐐 Classement général FIFA / EA FC</h2>
          <p className="text-[0.78rem] text-[var(--text-muted)]">Points cumulés sur tous les opus</p>
        </div>
        <Link href="/rankings/general" className="text-[0.82rem] font-semibold text-[var(--accent-gold)] no-underline hover:underline">
          Classement complet →
        </Link>
      </div>
      {entries.map((e, i) => (
        <div key={e.player.pseudo} className={`px-5 py-3 flex items-center gap-4 ${i > 0 ? "border-t border-[var(--border)]" : ""}`}>
          <span className="w-8 text-center font-bold text-[var(--text-muted)]">{MEDALS[e.rank - 1] ?? `#${e.rank}`}</span>
          <div className="flex-1 min-w-0">
            <Link href={`/players/${encodeURIComponent(e.player.pseudo)}`} className="font-semibold text-[0.9rem] text-[var(--text-primary)] no-underline hover:underline">
              {e.player.pseudo}
            </Link>
            <div className="text-[0.74rem] text-[var(--text-muted)]">
              {e.wins} titre{e.wins > 1 ? "s" : ""} · {e.games.length} opus
            </div>
          </div>
          <span className="font-bold text-[var(--accent-gold)]">{e.totalPoints.toLocaleString("fr-FR")} pts</span>
        </div>
      ))}
    </section>
  );
}
