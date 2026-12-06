import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import express from "express";

export function buildLocalWeb(output) {
  return spawn(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build"], {
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, NEXDESK_LOCAL_WEB_OUTPUT: output },
  });
}

export async function localWeb(output, api, origins) {
  const { middleware } = await import(pathToFileURL(resolve(output, "server", "index.mjs")).href);
  if (typeof middleware !== "function") throw new Error("Ban dung web khong dung kieu Node.");
  const hosts = new Set(origins.map((origin) => new URL(origin).host));
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (!hosts.has(req.headers.host?.toLowerCase())) {
      res.status(403).send("Nguon truy cap khong hop le.");
      return;
    }
    if (req.path === "/api" || req.path.startsWith("/api/")) return api(req, res);
    next();
  });
  app.use(express.static(resolve(output, "public"), { index: false, redirect: false }));
  app.use(middleware);
  return app;
}

export function openLocalBrowser(url) {
  const [command, ...args] =
    process.platform === "win32"
      ? ["rundll32.exe", "url.dll,FileProtocolHandler"]
      : [process.platform === "darwin" ? "open" : "xdg-open"];
  const browser = spawn(command, [...args, url], { stdio: "ignore", windowsHide: true });
  browser.on("error", () => console.log("Mo dia chi Local trong trinh duyet."));
  browser.unref();
}
