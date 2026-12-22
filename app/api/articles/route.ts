import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { paginated, created, unauthorized, forbidden, handleApiError, serverError, getPagination } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { isArticleCategory } from "@/lib/article-category";
import { tagMatchesGame } from "@/lib/game-series";
import { parseBody, articleCreateSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const { page, limit, skip } = getPagination(sp);
    const tag = sp.get("tag") ?? undefined;
    // ?status=all|draft|published (défaut : published, usage public)
    const status = sp.get("status") ?? "published";

    const category = sp.get("category");

    // ?game=ea-fc : un article est relié à un jeu par ses tags, saisis librement.
    // On retient donc, parmi les tags existants, ceux qui désignent ce jeu.
    const game = sp.get("game");
    const gameTags = game
      ? (await db.article.findMany({ select: { tags: true } })).flatMap((a) => a.tags).filter((t) => tagMatchesGame(t, game))
      : null;

    const where = {
      ...(status === "all" ? {} : { isPublished: status !== "draft" }),
      ...(isArticleCategory(category) && { category }),
      AND: [
        ...(tag ? [{ tags: { has: tag } }] : []),
        ...(gameTags ? [{ tags: { hasSome: [...new Set(gameTags)] } }] : []),
      ],
    };

    const [articles, total] = await Promise.all([
      db.article.findMany({
        where,
        skip,
        take: limit,
        orderBy: status === "published" ? { publishedAt: "desc" } : { updatedAt: "desc" },
        select: {
          id: true, title: true, slug: true, excerpt: true, coverImage: true, category: true,
          tags: true, publishedAt: true, authorName: true, isPublished: true, updatedAt: true,
        },
      }),
      db.article.count({ where }),
    ]);

    return paginated(articles, total, page, limit);
  } catch {
    return serverError();
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await getAuthUser(request);
    if (!actor) return unauthorized();
    if (!isStaff(actor.role)) return forbidden("Réservé à l'administration.");

    const body = await parseBody(request, articleCreateSchema);
    const article = await db.article.create({ data: body });
    return created(article);
  } catch (e) {
    return handleApiError(e);
  }
}
