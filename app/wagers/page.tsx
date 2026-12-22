"use client";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import WagerCard, { WagerCardData } from "../components/WagerCard";
import { useApi } from "@/hooks/useApi";
import { usePageParam, useQueryParam } from "@/hooks/useQueryParam";
import { useMutation } from "@/hooks/useMutation";
import { useAuth } from "@/hooks/useAuth";
import { formatMoney, payoutPreview } from "./wager-ui";
import WagerOnboarding, { canWager } from "./WagerOnboarding";
import type { GameProfile } from "../components/GameProfileManager";
import { seriesOf } from "@/lib/game-series";

interface ApiWager extends WagerCardData {
  gameId: string;
}

const TABS = [
  { key: "lobby", label: "Lobby" },
  { key: "mine", label: "Mes défis" },
];

export default function WagersPage() {
  const { player, isAuthenticated, refetch: refetchAuth } = useAuth();
  const { data: profiles, refetch: refetchProfiles } = useApi<GameProfile[]>(player ? "/api/game-profiles" : null);
  const ready = canWager(player) && (profiles?.length ?? 0) > 0;
  const [tab, setTab] = useQueryParam("tab", "lobby");
  const [gameFilter, setGameFilter] = useQueryParam("game");
  const [showCreate, setShowCreate] = useState(false);
  const [page, setPage] = usePageParam();

  const mine = tab === "mine";

  const params = new URLSearchParams();
  if (mine) params.set("mine", "true");
  if (gameFilter && !mine) params.set("game", gameFilter);
  params.set("page", String(page));

  const {
    data: wagers,
    meta,
    loading,
    refetch,
  } = useApi<ApiWager[]>(
    mine && !isAuthenticated ? null : `/api/wagers?${params.toString()}`,
    [tab, gameFilter, page, isAuthenticated],
  );

  const { data: games } = useApi<{ name: string; slug: string }[]>("/api/games?grouped=true");

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      <div className="flex items-start justify-between gap-4 mb-8 flex-wrap">
        <div>
          <h1 className="text-[2rem] font-black text-[var(--text-primary)] mb-2">
            Paris entre joueurs
          </h1>
          <p className="text-[0.95rem] text-[var(--text-secondary)] max-w-xl">
            Défie un joueur du même jeu, misez chacun votre part, et le
            vainqueur empoche la cagnotte. Dépôts et versements sécurisés par
            l&apos;administration.
          </p>
        </div>
        {player && (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="px-4 py-2 rounded-lg border-none font-semibold text-sm cursor-pointer bg-[var(--accent-green)] text-black hover:opacity-90 transition-opacity"
          >
            {showCreate ? "Fermer" : "+ Créer un défi"}
          </button>
        )}
      </div>

      {isAuthenticated && !player && (
        <p className="mb-7 text-[0.88rem] text-[var(--text-secondary)]">
          Votre compte n&apos;a pas de profil joueur :{" "}
          <Link href="/profile" className="text-[var(--accent-green)]">rattachez-le à un joueur</Link> pour lancer un défi.
        </p>
      )}

      {showCreate && player && profiles && !ready && (
        <WagerOnboarding player={player} onChange={() => { refetchAuth(); refetchProfiles(); }} />
      )}

      {showCreate && ready && profiles && (
        <CreateWagerForm
          profiles={profiles}
          onCreated={() => {
            setShowCreate(false);
            setTab("mine");
            setPage(1);
            refetch();
          }}
        />
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-5 flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setTab(t.key);
              setPage(1);
            }}
            className={`px-4 py-1.5 rounded-lg border border-[var(--border)] text-sm cursor-pointer transition-colors ${
              tab === t.key
                ? "bg-[var(--accent-green)] text-black font-semibold"
                : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
            }`}
          >
            {t.label}
          </button>
        ))}

        {!mine && (
          <select
            value={gameFilter}
            onChange={(e) => {
              setGameFilter(e.target.value);
              setPage(1);
            }}
            className="ml-auto bg-[var(--bg-card)] border border-[var(--border)] rounded-lg text-[var(--text-secondary)] px-3 py-1.5 text-[0.82rem] outline-none"
          >
            <option value="">Tous les jeux</option>
            {(games ?? []).map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {mine && !isAuthenticated ? (
        <div className="text-center py-12 text-[var(--text-muted)]">
          <p className="mb-3">Connectez-vous pour voir vos défis.</p>
          <Link
            href="/auth/login"
            className="text-[var(--accent-green)] no-underline hover:underline"
          >
            Se connecter
          </Link>
        </div>
      ) : loading ? (
        <div className="text-center py-12 text-[var(--text-muted)]">
          Chargement...
        </div>
      ) : !wagers || wagers.length === 0 ? (
        <div className="text-center py-12 text-[var(--text-muted)]">
          {mine ? "Vous n'avez aucun défi." : "Aucun défi ouvert pour le moment."}
        </div>
      ) : (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
          {wagers.map((w) => (
            <WagerCard key={w.id} wager={w} />
          ))}
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-8">
          {Array.from({ length: meta.totalPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-9 h-9 rounded-lg border border-[var(--border)] text-sm cursor-pointer ${
                p === page
                  ? "bg-[var(--accent-green)] text-black font-bold"
                  : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Formulaire de création ───────────────────────────────────

function CreateWagerForm({
  profiles,
  onCreated,
}: {
  profiles: GameProfile[];
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    title: "",
    gameId: "",
    stakeAmount: "",
    terms: "",
    visibility: "PUBLIC" as "PUBLIC" | "PRIVATE",
    opponentPseudo: "",
    acceptUntil: "",
  });

  // Un profil vaut pour tous les opus de sa série ; le défi, lui, précise l'opus.
  const { data: gamesFull } = useApi<{ id: string; name: string; slug: string }[]>(
    "/api/games",
  );
  const gameList = (gamesFull ?? []).filter((g) =>
    profiles.some((p) => p.game.slug === g.slug || (seriesOf(g.slug) && seriesOf(g.slug) === seriesOf(p.game.slug))),
  );

  const { mutate, loading } = useMutation("/api/wagers", "POST");

  const submit = async () => {
    if (!form.title.trim() || !form.gameId || !form.stakeAmount) {
      toast.error("Titre, jeu et mise sont requis.");
      return;
    }
    const stake = Number(form.stakeAmount);
    if (!Number.isInteger(stake) || stake < 100 || stake > 1_000_000) {
      toast.error("La mise doit être un nombre entier entre 100 et 1 000 000 XOF.");
      return;
    }

    // Défi direct : on résout le pseudo de l'adversaire en id joueur.
    let opponentId: string | undefined;
    if (form.opponentPseudo.trim()) {
      try {
        const res = await fetch(
          `/api/players/${encodeURIComponent(form.opponentPseudo.trim())}`,
        );
        const json = await res.json();
        opponentId = json?.data?.id;
        if (!opponentId) {
          toast.error("Adversaire introuvable.");
          return;
        }
      } catch {
        toast.error("Impossible de vérifier l'adversaire.");
        return;
      }
    }

    const result = await mutate({
      title: form.title.trim(),
      gameId: form.gameId,
      stakeAmount: stake,
      terms: form.terms.trim() || undefined,
      visibility: opponentId ? "PRIVATE" : form.visibility,
      opponentId,
      // Valable jusqu'à la fin du jour choisi
      acceptDeadline: form.acceptUntil ? new Date(`${form.acceptUntil}T23:59:59`).toISOString() : undefined,
    });
    if (result) {
      toast.success("Défi créé !");
      onCreated();
    }
  };

  const stakeNum = Number(form.stakeAmount) || 0;
  const preview = payoutPreview(stakeNum, 0);

  return (
    <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-6 mb-7">
      <h2 className="text-lg font-bold text-[var(--text-primary)] mb-4">
        Nouveau défi
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Titre du défi">
          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Défi FIFA BO3"
            className={inputCls}
          />
        </Field>

        <Field label="Jeu">
          <select
            value={form.gameId}
            onChange={(e) => setForm({ ...form, gameId: e.target.value })}
            className={inputCls}
          >
            <option value="">Choisir un jeu…</option>
            {gameList.map((g) => (
              <option key={g.slug} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="À accepter avant le (optionnel)">
          <input
            type="date"
            value={form.acceptUntil}
            onChange={(e) => setForm({ ...form, acceptUntil: e.target.value })}
            className={inputCls}
          />
        </Field>

        <Field label="Mise par joueur (XOF, 100 minimum)">
          <input
            type="number"
            min={100}
            step={1}
            value={form.stakeAmount}
            onChange={(e) => setForm({ ...form, stakeAmount: e.target.value })}
            placeholder="1000"
            className={inputCls}
          />
        </Field>

        <Field label="Adversaire (pseudo, optionnel)">
          <input
            value={form.opponentPseudo}
            onChange={(e) => setForm({ ...form, opponentPseudo: e.target.value })}
            placeholder="Laisser vide = défi ouvert"
            className={inputCls}
          />
        </Field>

        <div className="md:col-span-2">
          <Field label="Conditions / règles (optionnel)">
            <textarea
              value={form.terms}
              onChange={(e) => setForm({ ...form, terms: e.target.value })}
              placeholder="Plateforme, format, règles particulières…"
              rows={2}
              className={`${inputCls} resize-y`}
            />
          </Field>
        </div>
      </div>

      {stakeNum > 0 && (
        <p className="text-[0.8rem] text-[var(--text-muted)] mt-3">
          Cagnotte totale :{" "}
          <span className="text-[var(--accent-gold)] font-semibold">
            {formatMoney(preview.pot)}
          </span>{" "}
          — le vainqueur reçoit{" "}
          <span className="text-[var(--accent-green)] font-semibold">
            {formatMoney(preview.payout)}
          </span>
          .
        </p>
      )}

      <div className="flex gap-2 mt-5">
        <button
          onClick={submit}
          disabled={loading}
          className="px-5 py-2 rounded-lg border-none font-semibold text-sm cursor-pointer bg-[var(--accent-green)] text-black hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {loading ? "Création…" : "Lancer le défi"}
        </button>
      </div>
    </div>
  );
}

const inputCls =
  "w-full bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] px-3.5 py-2.5 text-[0.9rem] outline-none box-border";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}
