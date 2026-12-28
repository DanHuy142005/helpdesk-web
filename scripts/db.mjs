import "../backend/config.mjs";
import { resolve } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { createPool, migrate, transaction } from "../backend/db.mjs";
import { ensureSupportGroups } from "../backend/support-groups.mjs";
import { seed } from "../backend/seed.mjs";
import { startLocalDatabase } from "./database.mjs";

const command = process.argv[2] || "local";
let database;
if (!process.env.DATABASE_URL) database = await startLocalDatabase();
const pool = createPool(process.env.DATABASE_URL || database.url);
if (command === "local" || command === "migrate") {
  await migrate(pool);
  console.log("Database schema ready.");
}
if (command === "local" || command === "seed") {
  await migrate(pool);
  const result = await seed(pool, {
    accountsFile: resolve(".runtime/demo-accounts.json"),
    includeWorkspace: true,
  });
  console.log(
    result
      ? "Demo accounts created. Credentials: .runtime/demo-accounts.json"
      : "Existing data preserved; seed skipped.",
  );
}
if (command === "groups") {
  // Upgrade an existing database to support groups: supervisor accounts share the demo
  // password already stored in .runtime/demo-accounts.json, so no new secret is printed.
  await migrate(pool);
  const file = resolve(".runtime/demo-accounts.json");
  const saved = JSON.parse(await readFile(file, "utf8").catch(() => "[]"));
  const password = saved[0]?.password || randomBytes(18).toString("base64url");
  const created = await transaction(pool, (client) => ensureSupportGroups(client, { password }));
  if (created.length)
    await writeFile(
      file,
      JSON.stringify(
        [...saved, ...created.map(({ email, role }) => ({ email, role, password }))],
        null,
        2,
      ),
      { mode: 0o600 },
    );
  console.log(
    created.length
      ? `Created ${created.length} supervisor account(s): ${created.map((a) => a.email).join(", ")}`
      : "Support groups ready; supervisor accounts already exist.",
  );
}
if (command === "local") {
  console.log("PostgreSQL ready on 127.0.0.1:55432. Keep this terminal open.");
  const keepAlive = setInterval(() => {}, 60000);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, async () => {
      clearInterval(keepAlive);
      await pool.end();
      await database?.stop();
      process.exit(0);
    });
} else {
  await pool.end();
  await database?.stop();
}
