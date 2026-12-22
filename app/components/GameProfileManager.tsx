"use client";
import { useState } from "react";
import { toast } from "sonner";
import { useApi } from "@/hooks/useApi";
import { useMutation } from "@/hooks/useMutation";

export interface GameProfile { id: string; inGameName: string | null; game: { name: string; slug: string } }

const inputCls =
  "bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] px-3 py-2 text-[0.85rem] outline-none";

/** Liste et ajout de mes profils de jeu. */
export default function GameProfileManager({ onChange }: { onChange?: () => void }) {
  const { data: profiles, refetch } = useApi<GameProfile[]>("/api/game-profiles");
  const { data: games } = useApi<{ name: string; slug: string }[]>("/api/games?grouped=true");
  const [gameSlug, setGameSlug] = useState("");
  const [inGameName, setInGameName] = useState("");
  const add = useMutation("/api/game-profiles", "POST", undefined, "Jeu ajouté.");

  const changed = () => { refetch(); onChange?.(); };

  const submit = async () => {
    if (!gameSlug) return toast.error("Choisissez un jeu.");
    if (await add.mutate({ gameSlug, inGameName: inGameName.trim() || undefined })) {
      setGameSlug("");
      setInGameName("");
      changed();
    }
  };
  const remove = async (id: string) => {
    const res = await fetch(`/api/game-profiles/${id}`, { method: "DELETE" });
    if (res.ok) changed();
    else toast.error("La suppression a échoué.");
  };

  return (
    <div className="flex flex-col gap-2">
      {(profiles ?? []).map((p) => (
        <div key={p.id} className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">
          <div>
            <p className="text-[0.85rem] font-semibold text-[var(--text-primary)]">{p.game.name}</p>
            {p.inGameName && <p className="text-[0.72rem] text-[var(--text-muted)]">{p.inGameName}</p>}
          </div>
          <button onClick={() => remove(p.id)} className="text-[0.75rem] text-[var(--text-muted)] hover:text-[var(--accent-red)] bg-transparent border-none cursor-pointer">
            Retirer
          </button>
        </div>
      ))}
      <div className="flex gap-2 flex-wrap">
        <select aria-label="Jeu" value={gameSlug} onChange={(e) => setGameSlug(e.target.value)} className={inputCls}>
          <option value="">Choisir un jeu…</option>
          {(games ?? []).map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
        </select>
        <input aria-label="Pseudo dans le jeu" value={inGameName} maxLength={60} onChange={(e) => setInGameName(e.target.value)} placeholder="Pseudo dans le jeu (optionnel)" className={inputCls} />
        <button onClick={submit} disabled={add.loading} className="px-4 py-2 rounded-lg border-none font-semibold text-[0.82rem] cursor-pointer bg-[var(--accent-green)] text-black disabled:opacity-50">
          Ajouter
        </button>
      </div>
    </div>
  );
}
