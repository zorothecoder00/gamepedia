// ============================================================
// GAMEPEDIA TG — Fusion de joueurs (une même personne, plusieurs pseudos)
//
// Regroupe sur un seul joueur tous les pseudos donnés : déplace les
// pseudos (PlayerAlias) et les participations aux tournois, puis
// supprime les fiches devenues vides. Le pseudo de chaque tournoi
// (TournamentParticipant.pseudoUsed) est conservé.
//
// Par sécurité, refuse de fusionner une fiche qui porte d'autres
// données (compte utilisateur, équipe, classement, paris...) : à
// traiter à la main dans ce cas.
//
// Usage :
//   npx tsx prisma/merge-players.ts --main "Khaos" \
//     --first "Awledou" --last "AMOUSSOU-GUENOU" \
//     "Khaos" "Roronoa Zoro"
// --main  : pseudo principal (celui de l'URL /players/...)
// --name  : nom affiché (par défaut "NOM Prénom" si --first/--last)
// Idempotent : relançable sans effet de bord.
// ============================================================

import "dotenv/config";
import { db } from "../lib/prisma";

function parseArgs(argv: string[]) {
  const opts: Record<string, string> = {};
  const pseudos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) opts[a.slice(2)] = argv[++i];
    else pseudos.push(a);
  }
  return { opts, pseudos };
}

async function main() {
  const { opts, pseudos } = parseArgs(process.argv.slice(2));
  const mainPseudo = opts.main ?? pseudos[0];
  if (!mainPseudo || pseudos.length === 0) throw new Error("Usage : --main <pseudo> [--first X --last Y --name Z] <pseudo>...");
  if (!pseudos.includes(mainPseudo)) pseudos.unshift(mainPseudo);

  // Joueurs concernés : via les alias (casse ignorée), sinon via le pseudo principal
  const ids = new Set<string>();
  for (const pseudo of pseudos) {
    const alias = await db.playerAlias.findFirst({ where: { pseudo: { equals: pseudo, mode: "insensitive" } } });
    const player = alias ? null : await db.player.findFirst({ where: { pseudo: { equals: pseudo, mode: "insensitive" } } });
    const id = alias?.playerId ?? player?.id;
    if (!id) throw new Error(`Pseudo introuvable : ${pseudo}`);
    ids.add(id);
  }

  const players = await db.player.findMany({
    where: { id: { in: [...ids] } },
    include: { aliases: true, _count: true },
  });

  // Fiche conservée : celle qui porte le pseudo principal, sinon celle liée à un compte
  const mainAlias =
    (await db.playerAlias.findUnique({ where: { pseudo: mainPseudo } })) ??
    (await db.playerAlias.findFirst({ where: { pseudo: { equals: mainPseudo, mode: "insensitive" } } }));
  const keep =
    players.find((p) => p.userId) ??
    players.find((p) => p.id === mainAlias?.playerId) ??
    players.find((p) => p.pseudo.toLowerCase() === mainPseudo.toLowerCase())!;
  const others = players.filter((p) => p.id !== keep.id);

  for (const p of others) {
    const { aliases, soloTournamentEntries, ...rest } = p._count;
    const blocking = Object.entries(rest).filter(([, n]) => n > 0);
    if (p.userId || blocking.length) {
      throw new Error(`« ${p.pseudo} » a d'autres données (${p.userId ? "compte, " : ""}${blocking.map(([k]) => k).join(", ")}) : fusion manuelle.`);
    }
    void aliases;
    void soloTournamentEntries;
  }

  const name = opts.name ?? ([opts.last, opts.first].filter(Boolean).join(" ") || undefined);
  const mainDisplay = mainAlias?.pseudo ?? mainPseudo;

  await db.$transaction(async (tx) => {
    for (const p of others) {
      const parts = await tx.tournamentParticipant.findMany({ where: { playerId: p.id } });
      for (const part of parts) {
        const clash = await tx.tournamentParticipant.findUnique({
          where: { tournamentId_playerId: { tournamentId: part.tournamentId, playerId: keep.id } },
        });
        if (clash) throw new Error(`« ${p.pseudo} » et « ${keep.pseudo} » ont joué le même tournoi : ce ne peut pas être la même personne.`);
        await tx.tournamentParticipant.update({ where: { id: part.id }, data: { playerId: keep.id } });
      }
      await tx.playerAlias.updateMany({ where: { playerId: p.id }, data: { playerId: keep.id } });
      await tx.player.delete({ where: { id: p.id } });
    }
    // Pseudo principal libéré par la suppression des autres fiches
    await tx.player.update({
      where: { id: keep.id },
      data: {
        pseudo: mainDisplay,
        ...(name && { name }),
        ...(opts.first && { firstName: opts.first }),
        ...(opts.last && { lastName: opts.last }),
      },
    });
    // Le pseudo principal figure toujours parmi les alias
    await tx.playerAlias.upsert({ where: { pseudo: mainDisplay }, update: {}, create: { pseudo: mainDisplay, playerId: keep.id } });
  });

  const result = await db.player.findUnique({
    where: { id: keep.id },
    include: { aliases: true, soloTournamentEntries: { include: { tournament: { select: { name: true } } } } },
  });
  console.log(`✓ ${result!.name} — pseudo principal « ${result!.pseudo} »`);
  console.log(`  Pseudos : ${result!.aliases.map((a) => a.pseudo).join(", ")}`);
  for (const e of result!.soloTournamentEntries) {
    console.log(`  - ${e.tournament.name} (sous « ${e.pseudoUsed} », place ${e.finalPlacement ?? "—"})`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
