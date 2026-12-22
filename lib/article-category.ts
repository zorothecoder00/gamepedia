// Catégories d'articles : libellé, couleur et icône de chaque valeur de
// l'enum Prisma ArticleCategory. Utilisable côté client.
import type { ArticleCategory } from "@prisma/client";

export const ARTICLE_CATEGORIES: Record<ArticleCategory, { label: string; color: string; icon: string }> = {
  RESULTATS: { label: "Résultats", color: "var(--accent-green)", icon: "🏆" },
  ANALYSE:   { label: "Analyse",   color: "var(--accent-blue)",  icon: "📊" },
  ANNONCE:   { label: "Annonce",   color: "var(--tier-s)",       icon: "📢" },
  PORTRAIT:  { label: "Portrait",  color: "var(--tier-a)",       icon: "🎮" },
  ACTUALITE: { label: "Actualité", color: "var(--text-secondary)", icon: "📰" },
};

export const ARTICLE_CATEGORY_KEYS = Object.keys(ARTICLE_CATEGORIES) as [ArticleCategory, ...ArticleCategory[]];

export const isArticleCategory = (value: string | null): value is ArticleCategory =>
  value !== null && Object.hasOwn(ARTICLE_CATEGORIES, value);
