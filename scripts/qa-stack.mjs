// A throw-away copy of the whole system (PostgreSQL + API + web) for tests.
// DATABASE_URL from .env is never used, so real data cannot be touched.
import { fork } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
const webPort = 5193;
const databasePort = 55434;

export async function startQaStack({ build = true } = {}) {
  const child = fork(self, ["--child", ...(build ? ["--build"] : [])], {
    env: {
      ...process.env,
      // Set before .env is loaded: loadEnvFile keeps existing values.
      DATABASE_URL: "postgresql://disabled:disabled@127.0.0.1:1/disabled",
      APP_ORIGIN: `http://127.0.0.1:${webPort}`,
      SMS_WEBHOOK_URL: "",
    },
  });
  const stack = await new Promise((done, reject) => {
    child.once("message", done);
    child.once("exit", (code) => reject(new Error(`QA stack stopped (exit ${code}).`)));
  });
  return {
    ...stack,
    stop: async () => {
      if (child.exitCode !== null) return;
      child.disconnect();
      await once(child, "exit");
    },
  };
}

async function runChild() {
  const { startLocalDatabase } = await import("./database.mjs");
  const { buildLocalWeb, localWeb } = await import("./local-web.mjs");
  const { createPool, migrate } = await import("../backend/db.mjs");
  const { seed } = await import("../backend/seed.mjs");
  const { createApp } = await import("../backend/app.mjs");
  const { startTicketMaintenance } = await import("../backend/maintenance.mjs");
  const directory = await mkdtemp(join(tmpdir(), "helpdesk-qa-"));
  let database, pool, server, stopMaintenance;
  const stop = async (code) => {
    server?.close();
    server?.closeAllConnections();
    await stopMaintenance?.();
    await pool?.end();
    await database?.stop();
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.exit(code);
  };
  process.once("disconnect", () => void stop(0));
  process.on("SIGINT", () => {}); // The parent disconnects after Ctrl+C.
  try {
    const output = resolve(".runtime/local-web", String(webPort));
    if (process.argv.includes("--build") || !existsSync(join(output, "server/index.mjs"))) {
      const [code] = await once(buildLocalWeb(output), "exit");
      if (code !== 0) throw new Error("Build failed.");
    }
    database = await startLocalDatabase({ directory: join(directory, "pg"), port: databasePort });
    pool = createPool(database.url);
    await migrate(pool);
    const accountsFile = join(directory, "accounts.json");
    await seed(pool, { accountsFile, includeWorkspace: true });
    const origin = `http://127.0.0.1:${webPort}`;
    const web = await localWeb(output, createApp(pool, { origins: [origin] }), [origin]);
    server = web.listen(webPort, "127.0.0.1");
    await once(server, "listening");
    stopMaintenance = startTicketMaintenance(pool);
    process.send({ origin, accountsFile, databaseUrl: database.url });
  } catch (error) {
    console.error("QA stack failed:", error.message);
    await stop(1);
  }
}

if (process.argv.includes("--child")) await runChild();
