import { describe, it, expect } from "vitest";
import { otherPseudos, playerSearchRank } from "./player-search";

const khaos = {
  pseudo: "Khaos",
  name: "Jean Koffi",
  aliases: [{ pseudo: "KHAOS" }, { pseudo: "Roronoa Zoro" }, { pseudo: "ZORO" }],
};
const koro = { pseudo: "Le Koro", name: null, aliases: [{ pseudo: "Le Kôrô" }] };

describe("playerSearchRank", () => {
  it("trouve par pseudo principal, autre pseudo ou nom", () => {
    expect(playerSearchRank(khaos, "khaos")).toBe(0);
    expect(playerSearchRank(khaos, "zoro")).toBe(0);
    expect(playerSearchRank(khaos, "roro")).toBe(1);
    expect(playerSearchRank(khaos, "koffi")).toBe(2);
  });
  it("ignore accents, espaces et ordre des mots", () => {
    expect(playerSearchRank(koro, " lekôro ")).toBe(0);
    expect(playerSearchRank(khaos, "zoro roronoa")).toBe(3);
  });
  it("ne mélange pas les joueurs et ignore une recherche sans lettre", () => {
    expect(playerSearchRank(koro, "zoro")).toBeNull();
    expect(playerSearchRank(koro, "--")).toBeNull();
  });
});

describe("otherPseudos", () => {
  it("retire les variantes d'écriture", () => {
    expect(otherPseudos(khaos)).toEqual(["Roronoa Zoro", "ZORO"]);
    expect(otherPseudos(koro)).toEqual([]);
  });
});
