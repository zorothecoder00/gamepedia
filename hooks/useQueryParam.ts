"use client";
import { useCallback, useSyncExternalStore } from "react";

// ============================================================
// État conservé dans l'URL (?game=fifa-23&page=2), pour qu'une
// actualisation, un lien partagé ou le lien « Retour » retrouve la
// même vue.
//
// L'URL est modifiée avec history.replaceState (pris en charge
// nativement par le routeur Next.js) : pas de rechargement, pas de
// nouvelle entrée dans l'historique. La valeur par défaut n'ajoute
// aucun paramètre.
// ============================================================

const listeners = new Set<() => void>();

/** À appeler quand l'URL a changé (navigation Next.js comprise). */
export function notifyUrlChange() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

const getSearch = () => window.location.search;
// Côté serveur (et à l'hydratation), on part des valeurs par défaut ; le
// client bascule aussitôt sur celles de l'URL.
const getServerSearch = () => "";

export function useQueryParam(key: string, defaultValue = ""): [string, (value: string) => void] {
  const search = useSyncExternalStore(subscribe, getSearch, getServerSearch);
  const value = new URLSearchParams(search).get(key) ?? defaultValue;

  const setValue = useCallback(
    (next: string) => {
      const params = new URLSearchParams(window.location.search);
      if (next === defaultValue) params.delete(key);
      else params.set(key, next);
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
      notifyUrlChange();
    },
    [key, defaultValue],
  );

  return [value, setValue];
}

/** Numéro de page (?page=2), 1 par défaut ou si la valeur est invalide. */
export function usePageParam(): [number, (page: number) => void] {
  const [value, setValue] = useQueryParam("page", "1");
  const page = Number(value);
  const setPage = useCallback((next: number) => setValue(String(next)), [setValue]);
  return [Number.isInteger(page) && page > 0 ? page : 1, setPage];
}
