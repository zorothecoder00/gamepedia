import type { ArticleCategory } from "@prisma/client";
import { ARTICLE_CATEGORIES } from "@/lib/article-category";

export default function CategoryBadge({ category }: { category: ArticleCategory }) {
  const { label, color } = ARTICLE_CATEGORIES[category];
  return (
    <span
      className="text-[0.7rem] font-bold px-2 py-0.5 rounded"
      style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
    >
      {label}
    </span>
  );
}
