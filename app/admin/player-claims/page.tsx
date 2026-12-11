"use client";
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { useMutation } from "@/hooks/useMutation";
import { useAuth } from "@/hooks/useAuth";

type Status = "PENDING" | "APPROVED" | "REJECTED";

interface Claim {
  id: string;
  status: Status;
  message: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  reviewedBy: { username: string } | null;
  user: { id: string; username: string; email: string; emailVerifiedAt: string | null; createdAt: string };
  player: {
    id: string;
    pseudo: string;
    name: string | null;
    userId: string | null;
    aliases: { pseudo: string }[];
    _count: { soloTournamentEntries: number; claims: number };
  };
}

const TABS: { value: Status; label: string }[] = [
  { value: "PENDING", label: "En attente" },
  { value: "APPROVED", label: "Approuvées" },
  { value: "REJECTED", label: "Refusées" },
];

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export default function AdminPlayerClaimsPage() {
  const { me, loading: authLoading } = useAuth();
  const isStaff = me?.role === "ADMIN" || me?.role === "MODERATOR";
  const [status, setStatus] = useState<Status>("PENDING");

  const { data: claims, loading, refetch } = useApi<Claim[]>(
    isStaff ? `/api/admin/player-claims?status=${status}` : null,
    [isStaff, status],
  );

  if (authLoading) {
    return <div className="min-h-[50vh] grid place-items-center text-[var(--text-muted)]">Chargement...</div>;
  }

  if (!isStaff) {
    return (
      <div className="min-h-[50vh] grid place-items-center flex-col gap-3 text-[var(--text-muted)]">
        <p>Accès réservé à l&apos;administration.</p>
        <Link href="/" className="text-[var(--accent-green)] no-underline hover:underline">Retour à l&apos;accueil</Link>
      </div>
    );
  }

  return (
    <div className="max-w-[920px] mx-auto px-6 py-8">
      <Link href="/admin" className="inline-block text-[0.82rem] text-[var(--text-muted)] no-underline hover:text-[var(--text-secondary)] mb-5">
        ← Dashboard
      </Link>

      <h1 className="text-[2rem] font-black text-[var(--text-primary)] mb-2">Revendications de joueurs</h1>
      <p className="text-[0.95rem] text-[var(--text-secondary)] mb-6">
        Des comptes demandent à être rattachés à un joueur existant. Vérifiez l&apos;identité
        (contact, message, connaissance du joueur) avant d&apos;approuver : le compte récupère
        alors le palmarès du joueur.
      </p>

      <div className="flex gap-2 mb-6">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setStatus(t.value)}
            className={`px-4 py-1.5 rounded-lg border text-sm cursor-pointer transition-colors ${status === t.value ? "bg-[var(--accent-green)] text-black font-semibold border-[var(--accent-green)]" : "bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border)]"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Chargement...</div>
      ) : !claims || claims.length === 0 ? (
        <div className="text-center py-12 text-[var(--text-muted)]">
          {status === "PENDING" ? "Aucune demande en attente. 🎉" : "Aucune demande."}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {claims.map((c) => <ClaimCard key={c.id} claim={c} onReviewed={refetch} />)}
        </div>
      )}
    </div>
  );
}

function ClaimCard({ claim, onReviewed }: { claim: Claim; onReviewed: () => void }) {
  const [note, setNote] = useState("");
  const review = useMutation(`/api/admin/player-claims/${claim.id}`, "POST");
  const { user, player } = claim;
  const seen = new Set([player.pseudo.toLowerCase()]);
  const otherAliases = player.aliases
    .map((a) => a.pseudo)
    .filter((p) => !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
  const competing = player._count.claims - (claim.status === "PENDING" ? 1 : 0);

  const submit = async (action: "approve" | "reject") => {
    const r = await review.mutate({ action, note: note.trim() || undefined });
    if (r) onReviewed();
  };

  return (
    <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-5">
      <div className="grid sm:grid-cols-2 gap-4 mb-4">
        <div>
          <span className="text-[0.72rem] font-bold text-[var(--text-secondary)] uppercase tracking-wide">Compte</span>
          <div className="text-[1rem] font-bold text-[var(--text-primary)] mt-1">{user.username}</div>
          <div className="text-[0.8rem] text-[var(--text-muted)]">
            {user.email}{" "}
            {user.emailVerifiedAt ? (
              <span className="text-[var(--accent-green)]">✓ vérifié</span>
            ) : (
              <span className="text-[var(--accent-gold)]">email non vérifié</span>
            )}
          </div>
          <div className="text-[0.75rem] text-[var(--text-muted)]">Inscrit le {fmtDate(user.createdAt)}</div>
        </div>
        <div>
          <span className="text-[0.72rem] font-bold text-[var(--text-secondary)] uppercase tracking-wide">Joueur revendiqué</span>
          <div className="mt-1">
            <Link
              href={`/players/${encodeURIComponent(player.pseudo)}`}
              target="_blank"
              className="text-[1rem] font-bold text-[var(--text-primary)] no-underline hover:text-[var(--accent-green)]"
            >
              {player.pseudo} ↗
            </Link>
          </div>
          <div className="text-[0.8rem] text-[var(--text-muted)]">
            {player.name && player.name !== player.pseudo && <>{player.name} · </>}
            {player._count.soloTournamentEntries} tournoi(s)
          </div>
          {otherAliases.length > 0 && (
            <div className="text-[0.75rem] text-[var(--text-muted)]">Aussi : {otherAliases.join(", ")}</div>
          )}
        </div>
      </div>

      {claim.message && (
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 mb-4 text-[0.85rem] text-[var(--text-secondary)]">
          « {claim.message} »
        </div>
      )}

      {claim.status === "PENDING" && competing > 0 && (
        <p className="text-[0.8rem] text-[var(--accent-gold)] mb-4">
          ⚠ {competing} autre(s) demande(s) en attente pour ce joueur. Approuver celle-ci refusera les autres.
        </p>
      )}

      {claim.status === "PENDING" ? (
        <div className="pt-4 border-t border-[var(--border)]">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="Note (optionnelle, envoyée au demandeur en cas de refus)…"
            className="w-full bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] px-3.5 py-2.5 text-[0.88rem] outline-none box-border resize-y mb-3"
          />
          <div className="flex gap-2">
            <button
              onClick={() => submit("approve")}
              disabled={review.loading}
              className="px-5 py-2 rounded-lg border-none font-semibold text-sm cursor-pointer bg-[var(--accent-green)] text-black hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              Approuver
            </button>
            <button
              onClick={() => submit("reject")}
              disabled={review.loading}
              className="px-5 py-2 rounded-lg border border-[var(--border)] font-semibold text-sm cursor-pointer bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] disabled:opacity-50 transition-colors"
            >
              Refuser
            </button>
          </div>
        </div>
      ) : (
        <div className="pt-3 border-t border-[var(--border)] text-[0.78rem] text-[var(--text-muted)]">
          {claim.status === "APPROVED" ? "Approuvée" : "Refusée"}
          {claim.reviewedBy && <> par {claim.reviewedBy.username}</>}
          {claim.reviewedAt && <> le {fmtDate(claim.reviewedAt)}</>}
          {claim.reviewNote && <> — « {claim.reviewNote} »</>}
        </div>
      )}
    </div>
  );
}
