"use client";
import { useCallback, useSyncExternalStore } from "react";

// ============================================================
// Onglet actif conservé dans l'URL (?tab=resultats), pour qu'une
// actualisation ou un lien partagé rouvre le même onglet.
//
// L'URL est modifiée avec history.replaceState (pris en charge
// nativement par le routeur Next.js) : pas de rechargement, pas de
// nouvelle entrée dans l'historique. Le premier onglet n'ajoute
// aucun paramètre.
// ============================================================

/** "Résultats" → "resultats", "Vue d'ensemble" → "vue-d-ensemble". */
export function tabKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

const getSearch = () => window.location.search;
// Côté serveur (et à l'hydratation), on part du premier onglet ; le
// client bascule aussitôt sur l'onglet de l'URL.
const getServerSearch = () => "";

export function useTabParam(tabs: readonly string[]): [number, (index: number) => void] {
  const search = useSyncExternalStore(subscribe, getSearch, getServerSearch);
  const key = new URLSearchParams(search).get("tab");
  const found = key ? tabs.findIndex((t) => tabKey(t) === key) : -1;
  const active = found >= 0 ? found : 0;

  const setActive = useCallback(
    (index: number) => {
      const params = new URLSearchParams(window.location.search);
      if (index === 0) params.delete("tab");
      else params.set("tab", tabKey(tabs[index]));
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
      listeners.forEach((l) => l());
    },
    [tabs],
  );

  return [active, setActive];
}
