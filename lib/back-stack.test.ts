import { describe, expect, it } from "vitest";
import { backTarget, parentPath, visit } from "./back-stack";

const browse = (...urls: string[]) => urls.reduce<string[]>(visit, []);

describe("pile de retour", () => {
  it("revient à la page précédente avec sa requête", () => {
    const stack = browse("/games/fc-25", "/games/fc-25?tab=classement", "/players/Danny");
    expect(backTarget(stack)).toBe("/games/fc-25?tab=classement");
  });

  it("changer d'onglet ne change pas la destination", () => {
    const stack = browse("/players?search=da&page=2", "/players/Danny", "/players/Danny?tab=palmares");
    expect(backTarget(stack)).toBe("/players?search=da&page=2");
  });

  it("dépile au retour au lieu de faire des allers-retours", () => {
    const stack = browse("/games", "/games/fc-25?tab=joueurs", "/players/Danny", "/games/fc-25?tab=joueurs");
    expect(backTarget(stack)).toBe("/games");
  });

  it("passe d'un joueur à un autre", () => {
    expect(backTarget(browse("/players/Danny", "/players/Khaos"))).toBe("/players/Danny");
  });

  it("propose la page parente en arrivée directe", () => {
    expect(backTarget(browse("/games/fc-25?tab=joueurs"))).toBe("/games");
    expect(parentPath("/tournaments/ltes/bracket")).toBe("/tournaments/ltes");
    expect(parentPath("/admin/tournaments/ltes/matches")).toBe("/admin/tournaments");
    expect(parentPath("/games")).toBe("/");
    expect(parentPath("/auth/login")).toBe("/");
  });

  it("ne ramène pas à la connexion une fois connecté", () => {
    expect(backTarget(browse("/wagers?tab=mine", "/auth/login", "/profile"))).toBe("/wagers?tab=mine");
  });

  it("depuis la connexion, évite la page qui y redirige", () => {
    expect(backTarget(browse("/news", "/profile", "/auth/login"))).toBe("/news");
  });
});
