"use client";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { usePageParam } from "@/hooks/useQueryParam";
import type { GeneralRankingEntry } from "@/lib/general-ranking";

const MEDALS = ["🥇", "🥈", "🥉"];
const HEADERS = ["Rang", "Joueur", "Points", "Titres", "Top 3", "Tournois", "Opus joués"];

/** "EA Sports FC 25" → "FC 25" */
const shortName = (name: string) => name.replace("EA Sports ", "");

export default function GeneralRankingPage() {
  const [page, setPage] = usePageParam();
  const { data: entries, meta, loading } = useApi<GeneralRankingEntry[]>(`/api/rankings/general?page=${page}`);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      <div className="rounded-xl p-6 mb-8 border border-[rgba(255,204,0,0.3)] bg-[linear-gradient(135deg,rgba(255,204,0,0.1),var(--bg-primary))]">
        <h1 className="text-2xl font-black text-[var(--text-primary)] mb-1">🐐 Classement général FIFA / EA FC</h1>
        <p className="text-[0.85rem] text-[var(--text-secondary)]">
          Points cumulés sur tous les opus, toutes saisons confondues{meta ? ` · ${meta.total} joueurs classés` : ""}.
        </p>
        <p className="text-[0.78rem] text-[var(--text-muted)] mt-2">
          À égalité de points : titres, puis top 3, puis placement moyen. Pour les tournois les plus anciens,
          seules les places connues sont comptées.
        </p>
      </div>

      {loading ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Chargement...</div>
      ) : !entries || entries.length === 0 ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Aucun joueur classé.</div>
      ) : (
        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                {HEADERS.map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-[0.75rem] font-semibold text-[var(--text-muted)] whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.player.pseudo} className="border-b border-[var(--border)] last:border-b-0">
                  <td className="px-4 py-3.5 text-sm font-semibold text-[var(--text-secondary)] whitespace-nowrap">
                    {MEDALS[e.rank - 1] ? `${MEDALS[e.rank - 1]} ${e.rank}` : `#${e.rank}`}
                  </td>
                  <td className="px-4 py-3.5">
                    <Link href={`/players/${encodeURIComponent(e.player.pseudo)}`} className="font-semibold text-[0.9rem] text-[var(--text-primary)] no-underline hover:underline">
                      {e.player.pseudo}
                    </Link>
                    {e.player.city && <div className="text-[0.75rem] text-[var(--text-muted)]">{e.player.city}</div>}
                  </td>
                  <td className="px-4 py-3.5 font-bold text-[var(--accent-gold)]">{e.totalPoints.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-3.5 text-sm text-[var(--text-secondary)]">{e.wins}</td>
                  <td className="px-4 py-3.5 text-sm text-[var(--text-secondary)]">{e.top3Finishes}</td>
                  <td className="px-4 py-3.5 text-sm text-[var(--text-secondary)]">{e.tournamentsPlayed}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex gap-1.5 flex-wrap">
                      {e.games.map((g) => (
                        <Link
                          key={g.slug}
                          href={`/rankings/${g.slug}`}
                          className="text-[0.7rem] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-secondary)] no-underline whitespace-nowrap hover:border-[var(--border-bright)]"
                        >
                          {shortName(g.name)}
                        </Link>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-8">
          {Array.from({ length: meta.totalPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-9 h-9 rounded-lg border border-[var(--border)] text-sm cursor-pointer ${p === page ? "bg-[var(--accent-green)] text-black font-bold" : "bg-[var(--bg-card)] text-[var(--text-secondary)]"}`}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
