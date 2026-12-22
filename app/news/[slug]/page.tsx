"use client";
import { use } from "react";
import Link from "next/link";
import type { ArticleCategory } from "@prisma/client";
import CategoryBadge from "../../components/CategoryBadge";
import GameTag from "../../components/GameTag";
import MarkdownContent from "../../components/MarkdownContent";
import { useApi } from "@/hooks/useApi";
import { ARTICLE_CATEGORIES } from "@/lib/article-category";

interface Article {
  id: string; slug: string; title: string; excerpt?: string;
  content: string; coverImage: string | null; category: ArticleCategory;
  publishedAt: string | null; tags?: string[];
  authorName: string | null;
}

export default function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: article, loading } = useApi<Article>(`/api/articles/${slug}`);

  if (loading) {
    return <div className="max-w-[1280px] mx-auto my-16 text-center text-[var(--text-muted)]">Chargement...</div>;
  }
  if (!article) {
    return (
      <div className="max-w-[1280px] mx-auto my-16 text-center">
        <p className="text-[var(--text-muted)] mb-4">Article introuvable.</p>
        <Link href="/news" className="text-[var(--accent-green)] no-underline text-sm hover:underline">← Retour aux actualités</Link>
      </div>
    );
  }

  const category = ARTICLE_CATEGORIES[article.category];
  const author = article.authorName || "Rédaction";

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      {/* Breadcrumb */}
      <div className="flex gap-1.5 items-center mb-6 text-[0.8rem]">
        <Link href="/news" className="text-[var(--text-muted)] no-underline hover:text-[var(--text-secondary)]">Actualités</Link>
        <span className="text-[var(--border-bright)]">›</span>
        <span className="text-[var(--text-secondary)]">{category.label}</span>
      </div>

      <div className="grid [grid-template-columns:1fr_300px] gap-10">
        <article>
          {/* Meta */}
          <div className="flex items-center gap-2 mb-4">
            <CategoryBadge category={article.category} />
            <span className="text-[var(--text-muted)] text-[0.78rem]">
              {article.publishedAt
                ? new Date(article.publishedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
                : "Brouillon"}
            </span>
          </div>

          <h1 className="text-[1.75rem] font-black text-[var(--text-primary)] leading-snug mb-4">{article.title}</h1>

          {article.excerpt && (
            <p className="text-base text-[var(--text-secondary)] leading-[1.65] mb-6 pl-4 border-l-[3px] border-[var(--accent-green)] italic">
              {article.excerpt}
            </p>
          )}

          {/* Cover */}
          <div
            className="h-60 rounded-xl mb-8 border border-[var(--border)] flex items-center justify-center text-[4rem]"
            style={{
              background: article.coverImage
                ? `url(${article.coverImage}) center/cover`
                : "linear-gradient(135deg, rgba(0,230,118,0.12), rgba(79,195,247,0.06))",
            }}
          >
            {!article.coverImage && category.icon}
          </div>

          {/* Content */}
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-8">
            <MarkdownContent content={article.content} />
          </div>

          {/* Tags */}
          {article.tags && article.tags.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mt-6">
              {article.tags.map((tag) => <GameTag key={tag} name={tag} />)}
            </div>
          )}

          {/* Author */}
          <div className="flex items-center gap-3.5 mt-8 pt-6 border-t border-[var(--border)]">
            <div className="w-11 h-11 rounded-full flex items-center justify-center text-black font-bold text-sm shrink-0 bg-gradient-to-br from-[var(--accent-green)] to-[var(--accent-blue)]">
              {author.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="font-semibold text-sm text-[var(--text-primary)]">{author}</div>
              <div className="text-[0.75rem] text-[var(--text-muted)]">Rédaction GamePedia TG</div>
            </div>
          </div>
        </article>

        {/* Sidebar */}
        <aside className="sticky top-20">
          <Link
            href="/news"
            className="block text-center py-3 border border-[var(--border)] rounded-lg text-[var(--text-secondary)] no-underline text-sm bg-[var(--bg-card)] hover:border-[var(--border-bright)] transition-colors"
          >
            Toutes les actualités
          </Link>
        </aside>
      </div>
    </div>
  );
}
