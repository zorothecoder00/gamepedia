import { describe, expect, it } from "vitest";
import { findSeries, groupGames, opusNumber, seriesOf, tagMatchesGame } from "./game-series";

const game = (slug: string) => ({ slug });

describe("séries de jeux", () => {
  it("reconnaît tous les opus, y compris ceux à venir", () => {
    for (const slug of ["fifa-19", "ea-sports-fc-25", "ea-sports-fc-127", "ea-fc-28", "fc-28"]) {
      expect(seriesOf(slug)?.slug, slug).toBe("ea-fc");
    }
    expect(opusNumber("ea-sports-fc-127")).toBe(127);
  });

  it("ne confond pas un autre jeu, ni la série elle-même, avec un opus", () => {
    for (const slug of ["valorant", "fc-mobile", "fifa-mobile", "ea-fc"]) expect(seriesOf(slug), slug).toBeUndefined();
    expect(findSeries("ea-fc")?.name).toBe("EA FC / FIFA");
    expect(findSeries("fifa-23")).toBeUndefined();
  });

  it("relie un tag d'article à son jeu, quelle que soit l'écriture", () => {
    for (const tag of ["FIFA", "fifa 23", "EAFC 27", "FC26", "EA Sports FC 25", "ea-fc", "EA FC"]) {
      expect(tagMatchesGame(tag, "ea-fc"), tag).toBe(true);
    }
    for (const tag of ["valorant", "fc-mobile", "tournoi"]) expect(tagMatchesGame(tag, "ea-fc"), tag).toBe(false);
    expect(tagMatchesGame("FC 26", "ea-sports-fc-26")).toBe(true);
    expect(tagMatchesGame("FC 25", "ea-sports-fc-26")).toBe(false);
    expect(tagMatchesGame("fifa", "fifa-23")).toBe(false);
    expect(tagMatchesGame("Free Fire", "free-fire")).toBe(true);
  });

  it("regroupe les opus en une entrée, du plus récent au plus ancien", () => {
    const groups = groupGames(["ea-sports-fc-25", "ea-sports-fc-100", "fifa-19", "valorant"].map(game));
    expect(groups.map((g) => [g.series?.slug ?? null, g.games.map((x) => x.slug)])).toEqual([
      ["ea-fc", ["ea-sports-fc-100", "ea-sports-fc-25", "fifa-19"]],
      [null, ["valorant"]],
    ]);
  });
});
