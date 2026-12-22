import { describe, expect, it, vi } from "vitest";

vi.mock("./prisma", () => ({ db: {} }));

import { aggregateGamePlayers } from "./game-players";

const player = (id: string) => ({ id, pseudo: id, city: null, isVerified: false });

describe("aggregateGamePlayers", () => {
  it("regroupe les tournois d'un joueur et garde sa meilleure place", () => {
    const result = aggregateGamePlayers([
      { tournamentId: "t1", finalPlacement: 5, player: player("a"), team: null },
      { tournamentId: "t2", finalPlacement: 2, player: player("a"), team: null },
      { tournamentId: "t3", finalPlacement: null, player: player("a"), team: null },
      { tournamentId: "t1", finalPlacement: 1, player: player("b"), team: null },
    ]);
    expect(result.map((p) => [p.id, p.tournamentsPlayed, p.bestPlacement])).toEqual([
      ["a", 3, 2],
      ["b", 1, 1],
    ]);
  });

  it("place les joueurs sans placement après les classés", () => {
    const result = aggregateGamePlayers([
      { tournamentId: "t1", finalPlacement: null, player: player("a"), team: null },
      { tournamentId: "t1", finalPlacement: 9, player: player("b"), team: null },
    ]);
    expect(result.map((p) => p.id)).toEqual(["b", "a"]);
    expect(result[1].bestPlacement).toBeNull();
  });

  it("compte les membres d'une équipe engagée", () => {
    const team = { members: [{ player: player("a") }, { player: player("b") }] };
    const result = aggregateGamePlayers([{ tournamentId: "t1", finalPlacement: 1, player: null, team }]);
    expect(result).toHaveLength(2);
  });
});
