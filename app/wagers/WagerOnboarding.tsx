"use client";
import { useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import type { AuthPlayer } from "@/hooks/useAuth";
import GameProfileManager from "../components/GameProfileManager";

const RULES = [
  "Chaque joueur envoie sa mise à l'administration avant le match.",
  "Le vainqueur reçoit la cagnotte, moins l'éventuelle commission affichée sur le défi.",
  "Si les deux résultats déclarés se contredisent, l'administration tranche.",
  "Match nul ou non joué : ouvrez un litige, l'administration pourra rembourser les deux mises.",
  "Un défi annulé avant le match est remboursé par l'administration.",
  "Un dépôt déclaré mais jamais envoyé fait baisser votre score de confiance ; trop bas, vous ne pouvez plus parier.",
];

export const canWager = (player: AuthPlayer | null) => !!player?.acceptedWagerCgu && !!player.isAdult;

/** Étapes obligatoires avant de créer ou d'accepter un défi : conditions, majorité, profil de jeu. */
export default function WagerOnboarding({ player, onChange }: { player: AuthPlayer; onChange: () => void }) {
  const [cgu, setCgu] = useState(false);
  const [adult, setAdult] = useState(false);
  const consent = useMutation("/api/wagers/consent", "POST", undefined, "Conditions acceptées.");

  return (
    <div className="bg-[var(--bg-card)] border border-[var(--accent-gold)]/40 rounded-xl p-6 mb-7">
      <h2 className="text-lg font-bold text-[var(--text-primary)] mb-3">Avant de parier</h2>
      {!canWager(player) ? (
        <>
          <ul className="list-disc pl-5 mb-4 space-y-1 text-[0.85rem] text-[var(--text-secondary)]">
            {RULES.map((r) => <li key={r}>{r}</li>)}
          </ul>
          <label className="flex gap-2 items-start text-[0.85rem] text-[var(--text-primary)] mb-2 cursor-pointer">
            <input type="checkbox" checked={cgu} onChange={(e) => setCgu(e.target.checked)} className="mt-1" />
            J&apos;ai lu et j&apos;accepte ces conditions.
          </label>
          <label className="flex gap-2 items-start text-[0.85rem] text-[var(--text-primary)] mb-4 cursor-pointer">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-1" />
            Je certifie avoir 18 ans ou plus.
          </label>
          <button
            disabled={!cgu || !adult || consent.loading}
            onClick={async () => { if (await consent.mutate({ acceptedCgu: true, isAdult: true })) onChange(); }}
            className="px-5 py-2 rounded-lg border-none font-semibold text-sm cursor-pointer bg-[var(--accent-green)] text-black disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Continuer
          </button>
        </>
      ) : (
        <>
          <p className="text-[0.85rem] text-[var(--text-secondary)] mb-3">
            Indiquez le ou les jeux auxquels vous jouez : on ne peut défier qu&apos;un joueur du même jeu.
          </p>
          <GameProfileManager onChange={onChange} />
        </>
      )}
    </div>
  );
}
