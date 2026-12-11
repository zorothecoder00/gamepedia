"use client";
import { useEffect, useState } from "react";

/** Joueur sans compte, proposé à la revendication. */
export interface ClaimCandidate {
  id: string;
  pseudo: string;
  name: string | null;
  aliases: { pseudo: string }[];
  hasPendingClaim: boolean;
}

/**
 * Joueurs sans compte correspondant à `query` (pseudo, alias ou nom),
 * recherchés avec un léger délai pendant la frappe.
 */
export function useClaimCandidates(query: string) {
  const [results, setResults] = useState<ClaimCandidate[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      setSearching(true);
      try {
        const res = await fetch(`/api/player-claims/candidates?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const json = await res.json();
        setResults(res.ok ? json.data ?? [] : []);
      } catch {
        // requête annulée ou réseau indisponible
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return { results, searching };
}

/**
 * Recherche d'un joueur existant (pseudo, alias ou nom) puis sélection,
 * avec un message optionnel pour l'admin. Utilisé à l'inscription et sur /profile.
 */
export default function PlayerClaimPicker({ selected, onSelect, message, onMessageChange, autoFocus = false, initialQuery = "" }: {
  selected: ClaimCandidate | null;
  onSelect: (c: ClaimCandidate | null) => void;
  message: string;
  onMessageChange: (v: string) => void;
  autoFocus?: boolean;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const { results, searching } = useClaimCandidates(query);

  if (selected) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3 rounded-lg border border-[var(--accent-green)] bg-[var(--bg-primary)] px-3.5 py-3">
          <div>
            <div className="text-[0.9rem] font-semibold text-[var(--text-primary)]">{selected.pseudo}</div>
            <CandidateDetails candidate={selected} />
          </div>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-[0.78rem] text-[var(--accent-blue)] bg-transparent border-none cursor-pointer p-0 hover:underline shrink-0"
          >
            Changer
          </button>
        </div>
        {selected.hasPendingClaim && (
          <p className="text-[0.75rem] text-[var(--accent-gold)]">
            Une autre demande est déjà en cours pour ce joueur : un admin vérifiera les deux.
          </p>
        )}
        <div>
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">Message pour l&apos;admin (optionnel)</label>
          <textarea
            value={message}
            onChange={(e) => onMessageChange(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="Ex. : mon nom complet, les tournois joués, mon contact WhatsApp…"
            className="w-full bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] px-3.5 py-2.5 text-[0.85rem] outline-none box-border resize-y"
          />
        </div>
        <p className="text-[0.75rem] text-[var(--text-muted)]">
          Votre compte sera rattaché à ce joueur après vérification par un admin.
        </p>
      </div>
    );
  }

  return (
    <div>
      <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">Cherchez votre pseudo ou votre nom</label>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Ex. : Le Kokou"
        autoFocus={autoFocus}
        className="w-full bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] px-3.5 py-2.5 text-[0.9rem] outline-none box-border"
      />
      {query.trim().length >= 2 && (
        <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] overflow-hidden divide-y divide-[var(--border)]">
          {searching && results.length === 0 ? (
            <p className="px-3.5 py-3 text-[0.8rem] text-[var(--text-muted)]">Recherche…</p>
          ) : results.length === 0 ? (
            <p className="px-3.5 py-3 text-[0.8rem] text-[var(--text-muted)]">
              Aucun joueur trouvé (ou il est déjà rattaché à un compte). Vous pouvez vous inscrire comme nouveau joueur.
            </p>
          ) : (
            results.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelect(c)}
                className="block w-full text-left px-3.5 py-2.5 bg-transparent border-0 cursor-pointer hover:bg-[var(--bg-card)]"
              >
                <div className="text-[0.88rem] font-semibold text-[var(--text-primary)]">{c.pseudo}</div>
                <CandidateDetails candidate={c} />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Pseudos secondaires, sans le principal ni les variantes de casse. */
function distinctAliases(main: string, aliases: { pseudo: string }[]) {
  const seen = new Set([main.toLowerCase()]);
  return aliases
    .map((a) => a.pseudo)
    .filter((p) => !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
}

export function CandidateDetails({ candidate }: { candidate: ClaimCandidate }) {
  const otherAliases = distinctAliases(candidate.pseudo, candidate.aliases);
  if (!candidate.name && otherAliases.length === 0) return null;
  return (
    <div className="text-[0.75rem] text-[var(--text-muted)] mt-0.5">
      {candidate.name && candidate.name !== candidate.pseudo && <span>{candidate.name}</span>}
      {candidate.name && candidate.name !== candidate.pseudo && otherAliases.length > 0 && " · "}
      {otherAliases.length > 0 && <span>Aussi : {otherAliases.join(", ")}</span>}
    </div>
  );
}

