// ============================================================
// GAMEPEDIA TG — Pile des pages visitées (lien « ← Retour »)
//
// Chaque entrée est une URL interne complète (chemin + requête) : le
// retour rouvre donc le même onglet, les mêmes filtres, la même page.
// Fonctions pures ; le stockage est géré par hooks/useBackHref.ts.
// ============================================================

const MAX_ENTRIES = 50;

const pathOf = (url: string) => url.split("?")[0];
const isAuth = (url: string) => pathOf(url).startsWith("/auth/");

/** Pages qui renvoient vers la connexion si l'on n'est pas connecté. */
const isProtected = (url: string) => /^\/(profile|notifications)(\/|$)/.test(pathOf(url));

/** Pile après l'arrivée sur `url`. */
export function visit(stack: readonly string[], url: string): string[] {
  const next = [...stack];

  // Une fois sorti de la connexion, on n'y revient pas
  if (!isAuth(url)) {
    while (next.length > 0 && isAuth(next[next.length - 1])) next.pop();
  }

  const top = next[next.length - 1];
  if (top !== undefined && pathOf(top) === pathOf(url)) {
    // Même page : seul l'onglet ou un filtre a changé
    next[next.length - 1] = url;
  } else if (next[next.length - 2] === url) {
    // Retour en arrière (lien « Retour » ou bouton du navigateur)
    next.pop();
  } else {
    next.push(url);
  }
  return next.slice(-MAX_ENTRIES);
}

/** Page parente, quand on arrive directement sur une page (lien partagé…). */
export function parentPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "auth") return "/";
  // /admin/tournaments/[slug] n'existe pas
  if (parts[0] === "admin" && parts.length === 4) return "/admin/tournaments";
  return `/${parts.slice(0, -1).join("/")}`;
}

/** Destination du lien « Retour » pour la dernière page de la pile. */
export function backTarget(stack: readonly string[]): string | null {
  const current = stack[stack.length - 1];
  if (current === undefined) return null;
  for (let i = stack.length - 2; i >= 0; i--) {
    if (!(isAuth(current) && isProtected(stack[i]))) return stack[i];
  }
  return parentPath(pathOf(current));
}
