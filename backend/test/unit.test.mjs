// Pure backend rules: no PostgreSQL and no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, phoneSchema, optionalPhoneSchema, maskPhone } from "../phone.mjs";
import {
  canReadConversation,
  checkPassword,
  hashPassword,
  publicUser,
  ticketScope,
  tokenHash,
} from "../security.mjs";
import { validateAttachments } from "../attachments.mjs";
import { transaction } from "../db.mjs";
import { priorities, slaMinutes } from "../tickets.mjs";

test("phone: every accepted spelling normalizes to one number", () => {
  for (const value of ["0901234567", "090 123 45 67", "090-123-4567", "84901234567"])
    assert.equal(normalizePhone(value), "+84901234567", value);
  for (const value of ["+84901234567", "0084901234567", "+84 (0)901234567", "０９０１２３４５６７"])
    assert.equal(normalizePhone(value), "+84901234567", value);
});

test("phone: invalid values are rejected and blanks unlink the number", () => {
  for (const value of ["", "123", "abc", "+0123456789", "0901234567x", "+1234567890123456"])
    assert.equal(phoneSchema.safeParse(value).success, false, value);
  for (const value of ["", "   ", null]) assert.equal(optionalPhoneSchema.parse(value), null);
  assert.equal(maskPhone("+84901234567"), "••••••4567");
});

test("password: hashes are salted, verify correctly and never contain the password", async () => {
  const [first, second] = await Promise.all([
    hashPassword("Mật-khẩu-7"),
    hashPassword("Mật-khẩu-7"),
  ]);
  assert.notEqual(first, second);
  assert(!first.includes("Mật-khẩu-7"));
  assert.equal(await checkPassword("Mật-khẩu-7", first), true);
  assert.equal(await checkPassword("mật-khẩu-7", first), false);
});

test("publicUser never exposes the password hash or CSRF token", () => {
  const user = publicUser({ id: "1", name: "A", password_hash: "secret", csrf_token: "secret" });
  assert(!JSON.stringify(user).includes("secret"));
  assert.equal(user.phone, null);
});

test("tokenHash is deterministic and does not return the token", () => {
  assert.equal(tokenHash("abc"), tokenHash("abc"));
  assert.notEqual(tokenHash("abc"), tokenHash("abd"));
  assert.match(tokenHash("abc"), /^[a-f0-9]{64}$/);
});

test("ticketScope restricts every role except Admin and always uses parameters", () => {
  assert.deepEqual(ticketScope({ id: "u", role: "end-user" }), {
    sql: "t.requester_id = $1",
    values: ["u"],
  });
  assert.deepEqual(ticketScope({ id: "s", role: "technician" }, "x", 3), {
    sql: "x.assignee_id = $3",
    values: ["s"],
  });
  assert.deepEqual(ticketScope({ id: "h", role: "helpdesk" }, "x", 2), {
    sql: "(x.assignee_id = $2 OR (x.status = 'Mới' AND x.assignee_id IS NULL AND x.group_id IS NULL))",
    values: ["h"],
  });
  assert.deepEqual(ticketScope({ id: "v", role: "supervisor", group_id: "mang" }), {
    sql: "t.group_id = $1",
    values: ["mang"],
  });
  // A supervisor without a group matches no ticket.
  assert.deepEqual(ticketScope({ id: "v", role: "supervisor" }).values, [""]);
  assert.deepEqual(ticketScope({ id: "a", role: "admin" }), { sql: "TRUE", values: [] });
});

test("conversation is readable only by the requester and the current handler", () => {
  const ticket = { requester_id: "u", assignee_id: "t" };
  for (const [id, role, expected] of [
    ["u", "end-user", true],
    ["t", "technician", true],
    ["t", "helpdesk", true],
    ["other", "end-user", false],
    ["other", "technician", false],
    ["a", "admin", false],
  ])
    assert.equal(canReadConversation({ id, role }, ticket), expected, `${role}/${id}`);
});

test("attachments: content must match the declared type, size and count", () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  const file = (mimetype, buffer) => ({ mimetype, buffer });
  assert.doesNotThrow(() =>
    validateAttachments([
      file("image/png", png),
      file("image/jpeg", Buffer.from([255, 216, 255, 0])),
      file("application/pdf", Buffer.from("%PDF-1.7")),
      file("text/plain", Buffer.from("Nội dung")),
    ]),
  );
  for (const invalid of [
    file("image/png", Buffer.from("<script>")),
    file("text/html", Buffer.from("<b>x</b>")),
    file("text/plain", Buffer.from([65, 0, 66])),
    file("text/plain", Buffer.alloc(0)),
    file("text/plain", Buffer.alloc(5 * 1024 * 1024 + 1, 65)),
  ])
    assert.throws(() => validateAttachments([invalid]), { status: 400 });
  assert.throws(() => validateAttachments(Array(11).fill(file("image/png", png))), { status: 400 });
});

test("SLA: each priority has a limit and a higher priority is always shorter", () => {
  const limits = priorities.map((priority) => slaMinutes[priority]);
  assert.deepEqual(limits, [15, 30, 120, 1440]);
  assert.deepEqual(
    limits,
    [...limits].sort((a, b) => a - b),
  );
});

test("transaction commits on success, rolls back on failure and always releases", async () => {
  const run = async (operation) => {
    const log = [];
    const client = { query: async (sql) => log.push(sql), release: () => log.push("release") };
    const result = await transaction({ connect: async () => client }, operation).catch((e) => e);
    return { log, result };
  };
  assert.deepEqual(await run(async () => "ok"), {
    log: ["BEGIN", "COMMIT", "release"],
    result: "ok",
  });
  const failed = await run(async () => {
    throw new Error("boom");
  });
  assert.deepEqual(failed.log, ["BEGIN", "ROLLBACK", "release"]);
  assert.equal(failed.result.message, "boom");
});

test("database: an idle connection error is logged and does not stop the API", async () => {
  const { createPool } = await import("../db.mjs");
  const pool = createPool("postgres://user:secret@127.0.0.1:1/none");
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    // Without a listener, EventEmitter throws on "error" and Node exits.
    pool.emit("error", Object.assign(new Error("terminated"), { code: "57P01" }));
  } finally {
    console.error = original;
    await pool.end();
  }
  assert.match(logged.join("\n"), /57P01/);
});

test("API: a database outage answers 503 and is logged, not 400", async () => {
  const { default: request } = await import("supertest");
  const { createApp } = await import("../app.mjs");
  const down = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
    code: "ECONNREFUSED",
  });
  const app = createApp({ query: async () => Promise.reject(down) });
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    const health = await request(app).get("/api/health").expect(503);
    assert.match(health.body.error, /cơ sở dữ liệu/);
    const timeout = new Error("timeout exceeded when trying to connect");
    const slow = createApp({ query: async () => Promise.reject(timeout) });
    await request(slow).get("/api/health").expect(503);
    const bug = createApp({ query: async () => Promise.reject(new TypeError("x is undefined")) });
    await request(bug).get("/api/health").expect(500);
  } finally {
    console.error = original;
  }
  assert.match(logged.join("\n"), /\/api\/health.*ECONNREFUSED/);
});

test("trustProxy: private hops by default, configurable, can be switched off", async () => {
  const { trustProxy } = await import("../app.mjs");
  assert.equal(trustProxy(), "loopback, linklocal, uniquelocal");
  assert.equal(trustProxy("false"), false);
  assert.equal(trustProxy("1"), 1);
  assert.equal(trustProxy("10.0.0.5"), "10.0.0.5");
});

test("vnDate: calendar day follows Vietnam, not UTC", async () => {
  const { vnDate } = await import("../time.mjs");
  assert.equal(vnDate("2026-12-09T19:00:00Z"), "2026-12-10");
  assert.equal(vnDate("2026-12-09T16:59:59Z"), "2026-12-09");
});
