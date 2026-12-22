// ============================================================
// GAMEPEDIA TG — Jaquettes des jeux
//
// Associe à chaque jeu sa jaquette public/covers/<slug>.(jpg|png|webp).
// Pour un nouvel opus : déposer l'image, puis relancer le script.
// Ne touche jamais à une jaquette déjà renseignée.
//
// Lancer avec : npx tsx prisma/set-game-covers.ts [--dry-run]
// ============================================================

import "dotenv/config";
import { readdirSync } from "node:fs";
import { join, parse } from "node:path";
import { db } from "../lib/prisma";

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const covers = new Map(readdirSync(join(process.cwd(), "public", "covers")).map((f) => [parse(f).name, `/covers/${f}`]));
  const games = await db.game.findMany({ select: { slug: true, coverImage: true }, orderBy: { slug: "asc" } });
  for (const { slug, coverImage } of games) {
    const cover = covers.get(slug);
    if (coverImage) console.log(`= ${slug} : déjà ${coverImage}`);
    else if (!cover) console.log(`! ${slug} : pas d'image dans public/covers`);
    else {
      if (!dryRun) await db.game.update({ where: { slug }, data: { coverImage: cover } });
      console.log(`${dryRun ? "(simulation) " : ""}+ ${slug} → ${cover}`);
    }
  }
}

main().finally(() => db.$disconnect());
