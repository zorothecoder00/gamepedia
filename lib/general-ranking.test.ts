import { describe, expect, it, vi } from "vitest";

vi.mock("./prisma", () => ({ db: {} }));

import { buildGeneralRanking } from "./general-ranking";

const points = (playerId: string, finalPoints: number) => ({ playerId, teamId: null, finalPoints });
const place = (tournamentId: string, playerId: string, finalPlacement: number | null) => ({
  tournamentId, playerId, teamId: null, finalPlacement, prizeWon: null,
});
const tournament = (id: string, slug: string) => ({
  id, games: [{ game: { slug, name: slug } }],
});
const players = new Map(["a", "b"].map((id) => [id, { pseudo: id, city: null }]));
const tournaments = [tournament("t2", "ea-sports-fc-25"), tournament("t1", "fifa-23")];

describe("buildGeneralRanking", () => {
  it("cumule les points de plusieurs opus, listés dans l'ordre de sortie", () => {
    const [first, second] = buildGeneralRanking(
      [points("b", 100), points("a", 70), points("a", 70)],
      [place("t1", "b", 1), place("t1", "a", 2), place("t2", "a", 2)],
      tournaments,
      players,
    );
    expect(first).toMatchObject({ rank: 1, player: { pseudo: "a" }, totalPoints: 140, wins: 0, top3Finishes: 2, tournamentsPlayed: 2 });
    expect(first.games.map((g) => g.slug)).toEqual(["fifa-23", "ea-sports-fc-25"]);
    expect(second).toMatchObject({ rank: 2, player: { pseudo: "b" }, totalPoints: 100, wins: 1 });
  });

  it("départage une égalité de points par les titres", () => {
    const result = buildGeneralRanking(
      [points("a", 50), points("a", 50), points("b", 100)],
      [place("t1", "a", 3), place("t2", "a", 3), place("t1", "b", 1)],
      tournaments,
      players,
    );
    expect(result.map((e) => e.player.pseudo)).toEqual(["b", "a"]);
  });
});
