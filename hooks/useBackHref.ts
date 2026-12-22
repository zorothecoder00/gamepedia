"use client";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { backTarget, visit } from "@/lib/back-stack";
import { notifyUrlChange } from "./useQueryParam";

// Pile conservée par onglet du navigateur : elle survit à une actualisation.
const STORAGE_KEY = "gp-back-stack";
const listeners = new Set<() => void>();
let stack: string[] | null = null;

function getStack(): string[] {
  if (stack === null) {
    stack = [];
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
      if (Array.isArray(saved)) {
        // Chemins internes uniquement
        stack = saved.filter((u): u is string => typeof u === "string" && /^\/(?![/\\])/.test(u));
      }
    } catch {
      // Stockage indisponible ou illisible : on repart d'une pile vide
    }
  }
  return stack;
}

function recordVisit(url: string) {
  stack = visit(getStack(), url);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stack));
  } catch {
    // La pile reste en mémoire
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** URL de la page d'où vient le visiteur (null avant le premier rendu client). */
export function useBackHref(): string | null {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    recordVisit(search ? `${pathname}?${search}` : pathname);
    notifyUrlChange();
  }, [pathname, search]);

  return useSyncExternalStore(subscribe, () => backTarget(getStack()), () => null);
}
