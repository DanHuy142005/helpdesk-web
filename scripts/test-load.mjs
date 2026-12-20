// npm run test:load — load, volume and stress test on localhost with throw-away data.
// Options: --users 10,50,100  --tickets 100,2000  --seconds 15
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { startQaStack } from "./qa-stack.mjs";

const option = (name, fallback) => {
  const index = process.argv.indexOf("--" + name);
  return (index < 0 ? fallback : process.argv[index + 1]).split(",").map(Number);
};
const userLevels = option("users", "10,50,100");
const ticketLevels = option("tickets", "100,2000");
const [seconds] = option("seconds", "15");
const pollMs = 3000; // Same interval as useWorkspace in the web client.

const stack = await startQaStack({ build: false });
const pool = new pg.Pool({ connectionString: stack.databaseUrl });
const accounts = JSON.parse(await readFile(stack.accountsFile, "utf8"));

async function signIn({ email, password, role }) {
  const response = await fetch(stack.origin + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`Login failed: HTTP ${response.status}`);
  const { csrfToken } = await response.json();
  return { role, csrfToken, cookie: response.headers.get("set-cookie").split(";")[0] };
}

async function hit(samples, name, session, path, body) {
  const started = performance.now();
  let ok = false,
    bytes = 0;
  try {
    const response = await fetch(stack.origin + path, {
      method: body ? "POST" : "GET",
      signal: AbortSignal.timeout(20000),
      headers: {
        Cookie: session.cookie,
        ...(body ? { "Content-Type": "application/json", "X-CSRF-Token": session.csrfToken } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    bytes = (await response.arrayBuffer()).byteLength;
    ok = response.ok;
  } catch {
    // Timeouts and refused connections count as errors.
  }
  samples.push({ name, ok, bytes, ms: performance.now() - started });
}

const newTicket = {
  title: "Yêu cầu kiểm thử tải",
  description: "Nội dung được tạo tự động khi kiểm thử tải.",
  category: "Khác",
  priority: "Thấp",
};

function summarize(scenario, samples, elapsed) {
  const times = samples.map((sample) => sample.ms).sort((a, b) => a - b);
  const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))]);
  const pages = samples.filter((sample) => sample.name === "workspace" && sample.ok);
  return {
    scenario,
    requests: samples.length,
    "req/s": +(samples.length / elapsed).toFixed(1),
    "p50 ms": at(0.5),
    "p95 ms": at(0.95),
    "p99 ms": at(0.99),
    "errors %": +((samples.filter((s) => !s.ok).length / samples.length) * 100).toFixed(2),
    "workspace KB": Math.round(pages.reduce((n, s) => n + s.bytes, 0) / 1024 / (pages.length || 1)),
  };
}

// think=true behaves like open browser tabs; think=false sends as fast as possible.
async function run(scenario, sessions, users, think) {
  const samples = [];
  const started = performance.now();
  const end = started + seconds * 1000;
  await Promise.all(
    Array.from({ length: users }, async (_, index) => {
      const session = sessions[index % sessions.length];
      if (think) await delay(Math.random() * pollMs);
      for (let turn = 0; performance.now() < end; turn++) {
        const next = performance.now() + pollMs;
        if (session.role === "end-user" && turn % 5 === 4)
          await hit(samples, "create", session, "/api/tickets", newTicket);
        else await hit(samples, "workspace", session, "/api/workspace");
        if (think) await delay(Math.max(0, Math.min(next, end) - performance.now()));
      }
    }),
  );
  return summarize(scenario, samples, (performance.now() - started) / 1000);
}

try {
  const signedIn = await Promise.all(accounts.map(signIn));
  const of = (role) => signedIn.filter((session) => session.role === role);
  // 10% Admin, 10% Helpdesk, 10% Technician, 70% End User.
  const mix = Array.from({ length: 10 }, (_, i) => {
    const role = ["admin", "helpdesk", "technician"][i] || "end-user";
    return of(role)[i % of(role).length];
  });
  const results = [];
  for (const total of ticketLevels) {
    await pool.query(
      `INSERT INTO tickets(title,description,category,priority,requester_id,due_at,created_at,requested_priority,requested_category)
       SELECT 'Dữ liệu tải '||n,repeat('Mô tả sự cố. ',10),'Khác','Thấp',u.ids[1+n%array_length(u.ids,1)],
         now()+interval '1 day',now()-n*interval '10 minutes','Thấp','Khác'
       FROM generate_series(1,GREATEST(0,$1-(SELECT count(*)::int FROM tickets))) n,
         (SELECT array_agg(id) ids FROM users WHERE role='end-user') u`,
      [total],
    );
    await pool.query("ANALYZE tickets");
    await run("warm-up", mix, 5, true);
    for (const users of userLevels)
      results.push(await run(`${total} tickets, ${users} open tabs`, mix, users, true));
    results.push(await run(`${total} tickets, stress 50 clients`, mix, 50, false));
    const recovery = [];
    await hit(recovery, "workspace", mix[0], "/api/workspace");
    results.push(summarize(`${total} tickets, 1 Admin after stress`, recovery, 1));
  }
  console.table(results);
  console.log("Target: p95 < 1000 ms and errors < 1% at the number of users you expect.");
} finally {
  await pool.end();
  await stack.stop();
}
