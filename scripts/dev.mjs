import "../backend/config.mjs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { startLocalDatabase } from "./database.mjs";
import { createPool, migrate } from "../backend/db.mjs";
import { seed } from "../backend/seed.mjs";
import { createApp } from "../backend/app.mjs";
import { startTicketMaintenance } from "../backend/maintenance.mjs";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { startCloudflare } from "./cloudflare.mjs";
import { buildLocalWeb, localWeb, openLocalBrowser } from "./local-web.mjs";

const args = process.argv.slice(2);
const useCloudflare = args.includes("--cloudflare");
const useBuiltWeb = args.includes("--built");
async function freePort(start) {
  for (let port = start; port <= Math.min(65535, start + 100); port++) {
    const available = await new Promise((done) => {
      const probe = createServer();
      probe.once("error", () => done(false));
      probe.listen(port, "127.0.0.1", () => probe.close(() => done(true)));
    });
    if (available) return port;
  }
  throw new Error("Không tìm được cổng trống.");
}

const retryableDatabaseErrors = new Set([
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
  "57P03", // PostgreSQL is starting up or recovering.
]);

async function waitForDatabase(pool, configuredDatabase) {
  const target = configuredDatabase ? "PostgreSQL theo DATABASE_URL" : "PostgreSQL cuc bo";
  const check = configuredDatabase
    ? "Kiem tra ket noi mang va trang thai may chu PostgreSQL."
    : "Kiem tra PostgreSQL cuc bo va cong duoc cau hinh.";
  const maxAttempts = 3;
  console.log(`Dang ket noi ${target}...`);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const client = await pool.connect();
      client.release();
      return;
    } catch (error) {
      const detail = error.code || error.message;
      const retryable =
        retryableDatabaseErrors.has(error.code) ||
        error.message === "Connection terminated due to connection timeout" ||
        error.message === "Connection terminated unexpectedly";
      if (!retryable) {
        throw new Error(`Ket noi ${target} that bai (${detail}).`, { cause: error });
      }
      if (attempt === maxAttempts) {
        throw new Error(
          `Khong the ket noi ${target} sau ${maxAttempts} lan (${detail}). ${check}`,
          { cause: error },
        );
      }
      console.warn(
        `Ket noi ${target} chua san sang (${detail}). Dang thu lai (${attempt + 1}/${maxAttempts})...`,
      );
      await delay(attempt * 1000);
    }
  }
}

const port = await freePort(
  args.includes("--port") ? Number(args[args.indexOf("--port") + 1]) : 5173,
);
const apiPort = process.env.API_PORT ? Number(process.env.API_PORT) : await freePort(3001);
let db,
  pool,
  server,
  webServer,
  web,
  tunnel,
  stopMaintenance,
  stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  tunnel?.kill();
  web?.kill("SIGTERM");
  if (webServer) await new Promise((done) => webServer.close(done));
  if (server) await new Promise((done) => server.close(done));
  await stopMaintenance?.();
  await pool?.end();
  await db?.stop();
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop());
try {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) db = await startLocalDatabase();
  pool = createPool(databaseUrl || db.url);
  await waitForDatabase(pool, Boolean(databaseUrl));
  await migrate(pool);
  if (db) {
    const created = await seed(pool, {
      accountsFile: resolve(".runtime/demo-accounts.json"),
      includeWorkspace: true,
    });
    if (created) console.log("Tai khoan demo: .runtime/demo-accounts.json");
  }
  const localOrigins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  const output = resolve(".runtime/local-web", String(port));
  if (useBuiltWeb) {
    console.log("Dang tao ban web de chay tren Windows...");
    web = buildLocalWeb(output);
    const [code] = await once(web, "exit");
    web = undefined;
    if (code !== 0) throw new Error("Khong tao duoc ban web. Xem loi build o phia tren.");
  }
  let publicOrigin;
  if (useCloudflare) {
    console.log("Dang xin link Cloudflare Tunnel...");
    const cloudflare = startCloudflare(port);
    tunnel = cloudflare.process;
    publicOrigin = await cloudflare.ready;
    tunnel.once("exit", () => {
      if (stopping) return;
      console.error("Cloudflare Tunnel da ngat. Chay lai run-cloudflare.bat de mo link moi.");
      void stop(1);
    });
  }
  const app = createApp(pool, {
    origins: publicOrigin
      ? [...localOrigins, publicOrigin]
      : [...localOrigins, ...(process.env.APP_ORIGIN?.split(",") || [])],
  });
  server = app.listen(apiPort, "127.0.0.1");
  await new Promise((done, reject) => {
    server.once("listening", done);
    server.once("error", reject);
  });
  console.log(`NexDesk API ready: http://127.0.0.1:${apiPort}`);
  stopMaintenance = startTicketMaintenance(pool);
  if (useBuiltWeb) {
    const frontend = await localWeb(output, app, [
      ...localOrigins,
      ...(publicOrigin ? [publicOrigin] : []),
    ]);
    webServer = frontend.listen(port, "127.0.0.1");
    await once(webServer, "listening");
    const response = await fetch(localOrigins[0], { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Giao dien khoi dong loi (HTTP ${response.status}).`);
    await response.text();
    console.log(`Local: ${localOrigins[0]}`);
    if (args.includes("--open")) openLocalBrowser(localOrigins[0]);
  } else {
    web = spawn(
      process.execPath,
      [
        resolve("node_modules/vite/bin/vite.js"),
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--strictPort",
        ...(args.includes("--open") ? ["--open"] : []),
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          API_PORT: String(apiPort),
          ...(publicOrigin
            ? { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: new URL(publicOrigin).hostname }
            : {}),
        },
      },
    );
    web.on("exit", (code) => stop(code || 0));
    web.on("error", () => stop(1));
  }
  if (publicOrigin) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const response = await fetch(`${localOrigins[0]}/api/health`, {
        signal: AbortSignal.timeout(1500),
      }).catch(() => null);
      if (response?.ok) {
        console.log(
          `\nCloudflare URL: ${publicOrigin}\nGiu cua so nay mo khi su dung. Nhan Ctrl+C de dung.\n`,
        );
        break;
      }
      if (attempt === 49) throw new Error("Web chưa sẵn sàng qua cổng đã chọn.");
      await new Promise((done) => setTimeout(done, 500));
    }
  }
} catch (error) {
  if (!stopping) console.error("Khong the khoi dong:", error.message);
  await stop(1);
}
