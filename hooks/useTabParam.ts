"use client";
import { useCallback } from "react";
import { useQueryParam } from "./useQueryParam";

// Onglet actif conservé dans l'URL (?tab=resultats). Le premier onglet
// n'ajoute aucun paramètre.

/** "Résultats" → "resultats", "Vue d'ensemble" → "vue-d-ensemble". */
export function tabKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function useTabParam(tabs: readonly string[]): [number, (index: number) => void] {
  const [key, setKey] = useQueryParam("tab");
  const found = key ? tabs.findIndex((t) => tabKey(t) === key) : -1;

  const setActive = useCallback(
    (index: number) => setKey(index === 0 ? "" : tabKey(tabs[index])),
    [tabs, setKey],
  );

  return [found >= 0 ? found : 0, setActive];
}
