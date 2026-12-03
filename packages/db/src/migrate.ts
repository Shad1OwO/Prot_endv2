/**
 * Programmatic migrator: `bun run src/migrate.ts` (or `bun run db:migrate` at the root).
 * In Docker: `docker compose exec api bun run packages/db/src/migrate.ts`.
 * Applies every pending SQL file in ../migrations in order, tracked in drizzle.__drizzle_migrations.
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./client";

export const MIGRATIONS_FOLDER = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

export async function runMigrations(url?: string): Promise<void> {
  const handle = createDb(url, { max: 1 });
  try {
    await migrate(handle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await handle.close();
  }
}

if (import.meta.main) {
  const started = Date.now();
  runMigrations()
    .then(() => {
      console.log(`[migrate] database is up to date (${Date.now() - started} ms)`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      console.error("[migrate] failed:", err);
      process.exit(1);
    });
}
