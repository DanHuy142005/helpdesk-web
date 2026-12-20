import { resolve } from "node:path";
import { once } from "node:events";

import "../backend/config.mjs";
import { createPool, migrate } from "../backend/db.mjs";
import { createApp } from "../backend/app.mjs";
import { startTicketMaintenance } from "../backend/maintenance.mjs";
import { localWeb } from "./local-web.mjs";

const port = Number(process.env.PORT || 8080);

const origins = (process.env.APP_ORIGIN || "http://localhost:8080,http://127.0.0.1:8080")
  .split(",")
  .map((origin) => origin.trim());

const pool = createPool();

await migrate(pool);

const api = createApp(pool, { origins });

const web = await localWeb(resolve(".docker-web"), api, origins);

const server = web.listen(port, "0.0.0.0");

await once(server, "listening");

const stopMaintenance = startTicketMaintenance(pool);

console.log(`Helpdesk is running on port ${port}`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server.close(async () => {
      await stopMaintenance();
      await pool.end();
      process.exit(0);
    });
  });
}
