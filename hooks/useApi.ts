"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";

interface ApiState<T> {
  data: T | null;
  meta: { total: number; page: number; limit: number; totalPages: number } | null;
  loading: boolean;
  error: string | null;
}

/**
 * Hook pour les requêtes GET.
 * - `url` : null pour ne pas déclencher le fetch (ex: url conditionnelle)
 * - `deps` : dépendances supplémentaires qui re-déclenchent le fetch
 * - `headers` : headers optionnels (ex: Authorization)
 */
export function useApi<T>(
  url: string | null,
  deps: unknown[] = [],
  headers?: Record<string, string>,
  options?: { silent?: boolean },
) {
  const silent = options?.silent ?? false;
  const [state, setState] = useState<ApiState<T>>({
    data: null,
    meta: null,
    loading: !!url,
    error: null,
  });

  const headersStr = headers ? JSON.stringify(headers) : null;

  // Seule la dernière requête lancée compte : une réponse plus lente à une
  // requête précédente ne doit pas écraser le résultat courant.
  const lastRequest = useRef(0);

  const refetch = useCallback(() => {
    if (!url) return;
    const request = ++lastRequest.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetch(url, headersStr ? { headers: JSON.parse(headersStr) as Record<string, string> } : undefined)
      .then((r) => r.json())
      .then((res) => {
        if (request !== lastRequest.current) return;
        if (res.error) {
          setState((s) => ({ ...s, loading: false, error: res.error }));
          if (!silent) toast.error(res.error);
        } else {
          setState({
            data: res.data ?? null,
            meta: res.meta ?? null,
            loading: false,
            error: null,
          });
        }
      })
      .catch(() => {
        if (request !== lastRequest.current) return;
        const msg = "Erreur réseau";
        setState((s) => ({ ...s, loading: false, error: msg }));
        if (!silent) toast.error(msg);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, headersStr, silent, ...deps]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { ...state, refetch };
}
