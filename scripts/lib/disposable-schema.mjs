// Shared by the scripts/verify-*.mjs integration checks: builds the API's database in a disposable schema of the LOCAL
// database by applying apps/api/migrations/*.sql in the order the API applies them (apps/api/src/db/migrate.ts), one
// transaction per file, with every public object rewritten to the disposable schema.
// Run the scripts from the repository root, after npm run build -w @edupath/api.
import { readdir, readFile } from "node:fs/promises";
import { sortMigrationFiles } from "../../apps/api/dist/db/migrate.js";

const directory = "apps/api/migrations";

/** The migration's SQL for `schema`: public objects, 'public' literals and the pinned search_path of functions. */
export const inSchema = (schema, sql) => sql.replaceAll("public.", `${schema}.`).replaceAll("'public'", `'${schema}'`)
  .replaceAll("SET search_path=public,pg_temp", `SET search_path=${schema},pg_temp`)
  .replaceAll("SET search_path = pg_catalog, public", `SET search_path = pg_catalog, ${schema}`);

/** Every migration file name, in the order the API applies them. */
export const migrationFiles = async () => sortMigrationFiles(await readdir(directory));

/**
 * Applies the migrations to `schema`, in order, one transaction per file; the search_path of each transaction is the
 * disposable schema only, whatever the pool's. `only` keeps some of the files (e.g. `(file) => file < "020"`) so a
 * script can check a data migration between two steps. Returns the names of the files applied.
 */
export async function applyMigrations(pool, schema, { only = () => true } = {}) {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error("A disposable schema name is lowercase letters, digits and _");
  const files = (await migrationFiles()).filter(only);
  const client = await pool.connect();
  try {
    for (const file of files) {
      const sql = inSchema(schema, await readFile(`${directory}/${file}`, "utf8"));
      await client.query("BEGIN");
      try {
        await client.query(`SET LOCAL search_path = ${schema}`);
        await client.query(sql);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed in the disposable schema: ${error.message}`, { cause: error });
      }
    }
  } finally {
    client.release();
  }
  return files;
}
