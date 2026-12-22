import { NextRequest } from "next/server";
import { db } from "@/lib/prisma";
import { paginated, created, unauthorized, forbidden, handleApiError, serverError, getPagination } from "@/lib/api";
import { getAuthUser, isStaff } from "@/lib/auth";
import { parseBody, playerCreateSchema } from "@/lib/validation";
import { playsGames } from "@/lib/game-players";
import { resolveGameIds } from "@/lib/games";
import { normalizeSearch, playerSearchRank } from "@/lib/player-search";

const LIST_SELECT = {
  id: true, pseudo: true, name: true, city: true, region: true, isVerified: true, isActive: true,
  aliases: { select: { pseudo: true }, orderBy: { createdAt: "asc" as const } },
  gameProfiles: { select: { game: { select: { name: true, slug: true } } } },
  teamMemberships: {
    where: { leftAt: null },
    select: { team: { select: { name: true, tag: true, slug: true } } },
  },
};

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const { page, limit, skip } = getPagination(sp);
    const search = sp.get("search")?.trim();
    const game = sp.get("game") ?? undefined;
    const city = sp.get("city")?.trim();

    // Joueurs ayant un profil sur ce jeu ou ayant participé à l'un de ses
    // tournois (les imports de tournois ne créent pas de profil de jeu).
    const gameIds = game ? await resolveGameIds(game) : null;
    const where = gameIds
      ? { OR: [{ gameProfiles: { some: { gameId: { in: gameIds } } } }, playsGames(gameIds)] }
      : {};

    // Recherche (pseudo principal, autres pseudos, nom) et ville : comparées ici
    // plutôt qu'en SQL pour ignorer accents, espaces et ponctuation.
    if (search || city) {
      const cityKey = city ? normalizeSearch(city) : "";
      const candidates = await db.player.findMany({
        where,
        orderBy: { pseudo: "asc" },
        select: { id: true, pseudo: true, name: true, city: true, aliases: { select: { pseudo: true } } },
      });
      const matches = candidates
        .filter((p) => !city || (cityKey && normalizeSearch(p.city ?? "").includes(cityKey)))
        .map((p) => ({ id: p.id, rank: search ? playerSearchRank(p, search) : 0 }))
        .filter((m): m is { id: string; rank: number } => m.rank !== null)
        .sort((a, b) => a.rank - b.rank); // tri stable : ordre alphabétique conservé

      const ids = matches.slice(skip, skip + limit).map((m) => m.id);
      const rows = await db.player.findMany({ where: { id: { in: ids } }, select: LIST_SELECT });
      rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return paginated(rows, matches.length, page, limit);
    }

    const [players, total] = await Promise.all([
      db.player.findMany({
        where,
        skip,
        take: limit,
        orderBy: { pseudo: "asc" },
        select: LIST_SELECT,
      }),
      db.player.count({ where }),
    ]);

    return paginated(players, total, page, limit);
  } catch {
    return serverError();
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await getAuthUser(request);
    if (!actor) return unauthorized();
    if (!isStaff(actor.role)) return forbidden("Réservé à l'administration.");

    const { pseudo, city, region, userId } = await parseBody(request, playerCreateSchema);

    const player = await db.player.create({
      data: { pseudo, city, region, userId },
    });

    return created(player);
  } catch (e) {
    return handleApiError(e);
  }
}
