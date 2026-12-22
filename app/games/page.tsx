"use client";
import Image from "next/image";
import Link from "next/link";
import GameCover from "../components/GameCover";
import GameTag from "../components/GameTag";
import { useApi } from "@/hooks/useApi";
import { useQueryParam } from "@/hooks/useQueryParam";
import type { CatalogGame } from "@/lib/games";

// ─── Couleurs par slug (pas de champ color en base) ──────────
const GAME_COLORS: Record<string, string> = {
  "valorant":          "#e63030",
  "free-fire":         "#ff8c00",
  "fifa-25":           "#00c44a",
  "mobile-legends":    "#ffcc00",
  "cs2":               "#e3a04f",
  "pubg-mobile":       "#f5c518",
  "league-of-legends": "#c89b3c",
};
function getGameColor(slug: string) {
  return GAME_COLORS[slug] ?? "#00c44a";
}

const PLATFORMS = ["Tous", "PC", "Mobile", "Console"];

export default function GamesPage() {
  const [filter, setFilter] = useQueryParam("platform", "Tous");
  const { data: games, loading } = useApi<CatalogGame[]>("/api/games?grouped=true");

  const filtered = filter === "Tous"
    ? (games ?? [])
    : (games ?? []).filter((g) => g.platforms?.includes(filter));

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      <div className="mb-8">
        <h1 className="text-[2rem] font-black text-[var(--text-primary)] mb-2">Catalogue des Jeux</h1>
        <p className="text-[0.95rem] text-[var(--text-secondary)]">
          {loading ? "Chargement..." : `${games?.length ?? 0} ${games?.length === 1 ? "jeu actif" : "jeux actifs"} sur la plateforme GamePedia TG`}
        </p>
      </div>

      {/* Filtres plateforme */}
      <div className="flex gap-2 mb-8 flex-wrap items-center">
        <span className="text-sm text-[var(--text-muted)] mr-1">Plateforme :</span>
        {PLATFORMS.map((p) => (
          <button
            key={p}
            onClick={() => setFilter(p)}
            className={`px-3.5 py-1.5 rounded-lg border border-[var(--border)] text-sm cursor-pointer transition-colors ${
              filter === p
                ? "bg-[var(--accent-green)] text-black font-semibold border-transparent"
                : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Chargement des jeux...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Aucun jeu disponible.</div>
      ) : (
        <div className="grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
          {filtered.map((game) => {
            const color = getGameColor(game.slug);
            if (game.opuses.length > 0) return <SeriesCard key={game.slug} game={game} color={color} />;
            return (
              <Link key={game.slug} href={`/games/${game.slug}`} className="no-underline">
                <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl overflow-hidden cursor-pointer transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--border-bright)]">
                  {/* Banner */}
                  <div
                    className="h-20 flex items-center justify-center text-[2.5rem]"
                    style={{
                      background: `linear-gradient(135deg, ${color}18, ${color}06)`,
                      borderBottom: `1px solid ${color}28`,
                    }}
                  >
                    {game.coverImage
                      ? <GameCover name={game.name} src={game.coverImage} className="h-16 !rounded" />
                      : game.logo
                      ? <Image src={game.logo} alt={game.name} width={48} height={48} className="object-contain" unoptimized />
                      : "🎮"}
                  </div>

                  {/* Content */}
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-base font-bold text-[var(--text-primary)]">{game.name}</h3>
                      {game.genre && <GameTag name={game.genre} color={color} />}
                    </div>
                    <p className="text-[0.82rem] text-[var(--text-muted)] leading-relaxed mb-4">{game.description}</p>
                    <div className="flex gap-1.5 mb-4 flex-wrap">
                      {(game.platforms ? game.platforms.split(",") : []).map((p) => (
                        <span key={p} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded px-1.5 text-[0.7rem] text-[var(--text-muted)]">{p.trim()}</span>
                      ))}
                    </div>
                    <div className="flex gap-4 pt-3 border-t border-[var(--border)]">
                      <div>
                        <div className="font-bold text-[1.1rem]" style={{ color }}>{game.playerCount}</div>
                        <div className="text-[0.7rem] text-[var(--text-muted)]">Joueurs</div>
                      </div>
                      <div>
                        <div className="font-bold text-[1.1rem] text-[var(--accent-gold)]">{game.tournamentCount}</div>
                        <div className="text-[0.7rem] text-[var(--text-muted)]">Tournois</div>
                      </div>
                      <div className="ml-auto self-center">
                        <span className="text-[0.8rem] font-semibold" style={{ color }}>Voir →</span>
                      </div>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Une série (EA FC / FIFA) : une seule carte, pleine largeur, avec ses jaquettes. */
function SeriesCard({ game, color }: { game: CatalogGame; color: string }) {
  return (
    <Link
      href={`/games/${game.slug}`}
      className="col-span-full no-underline bg-[var(--bg-card)] border border-[var(--border)] rounded-xl overflow-hidden transition-colors hover:border-[var(--border-bright)]"
    >
      <div className="flex gap-3 overflow-x-auto p-5" style={{ background: `linear-gradient(135deg, ${color}18, ${color}06)`, borderBottom: `1px solid ${color}28` }}>
        {game.opuses.map((o) => (
          <GameCover key={o.slug} name={o.name} src={o.coverImage} className="w-28 sm:w-32 shrink-0" />
        ))}
      </div>
      <div className="p-5 flex items-end justify-between gap-6 flex-wrap">
        <div className="flex-1 min-w-[240px]">
          <div className="flex items-center gap-3 mb-1.5">
            <h2 className="text-xl font-black text-[var(--text-primary)]">{game.name}</h2>
            {game.genre && <GameTag name={game.genre} color={color} />}
          </div>
          <p className="text-[0.85rem] text-[var(--text-muted)] leading-relaxed">{game.description}</p>
        </div>
        <div className="flex gap-6 items-end">
          {[
            { label: "Opus", value: game.opuses.length, valueColor: "var(--text-primary)" },
            { label: "Joueurs", value: game.playerCount, valueColor: color },
            { label: "Tournois", value: game.tournamentCount, valueColor: "var(--accent-gold)" },
          ].map((s) => (
            <div key={s.label}>
              <div className="font-bold text-[1.1rem]" style={{ color: s.valueColor }}>{s.value}</div>
              <div className="text-[0.7rem] text-[var(--text-muted)]">{s.label}</div>
            </div>
          ))}
          <span className="text-[0.85rem] font-semibold" style={{ color }}>Voir →</span>
        </div>
      </div>
    </Link>
  );
}
