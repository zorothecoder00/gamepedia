import "dotenv/config";
import { defineConfig } from "prisma/config";

// URL utilisée uniquement par la CLI Prisma (migrations, seed) — l'application,
// elle, se connecte via lib/prisma.ts avec DATABASE_URL (pooler).
// Les migrations doivent passer par l'endpoint DIRECT de Neon : le pooler
// (PgBouncer) ne tient pas le verrou pg_advisory_lock de `prisma migrate`
// (erreur P1002 « Timed out trying to acquire a postgres advisory lock »).
// DIRECT_URL si défini, sinon DATABASE_URL sans le suffixe "-pooler".
const migrationUrl =
  process.env.DIRECT_URL ?? (process.env.DATABASE_URL ?? "").replace("-pooler.", ".");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: migrationUrl,
  },
});
