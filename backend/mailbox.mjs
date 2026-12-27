import { randomUUID } from "node:crypto";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { assert } from "./security.mjs";

// The virtual mailbox is public: anyone who knows an account's email can read its codes.
// It is therefore off unless the server sets VIRTUAL_MAILBOX=on, e.g. during a demo.
export const mailboxEnabled = () => process.env.VIRTUAL_MAILBOX === "on";

/** Store a message in the virtual mailbox and drop messages older than one day. */
export async function deliverVirtualMail(client, { recipient, subject, body }) {
  await client.query("DELETE FROM virtual_mails WHERE created_at < now() - interval '1 day'");
  await client.query("INSERT INTO virtual_mails(id,recipient,subject,body) VALUES($1,$2,$3,$4)", [
    randomUUID(),
    recipient.toLowerCase(),
    subject,
    body,
  ]);
}

export function mountMailboxRoutes(app, pool) {
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Bạn mở hộp thư quá nhiều lần. Vui lòng thử lại sau 15 phút." },
  });
  app.get("/api/mailbox/status", (_req, res) => res.json({ enabled: mailboxEnabled() }));
  app.get("/api/mailbox", limit, async (req, res) => {
    assert(mailboxEnabled(), 404, "Hộp thư ảo đang tắt.");
    const { address } = z
      .object({
        address: z
          .string()
          .trim()
          .email("Email không hợp lệ.")
          .max(254)
          .transform((value) => value.toLowerCase()),
      })
      .parse(req.query);
    const { rows } = await pool.query(
      `SELECT id,subject,body,created_at FROM virtual_mails
       WHERE recipient=$1 AND created_at > now() - interval '1 day'
       ORDER BY created_at DESC LIMIT 20`,
      [address],
    );
    res.json({ address, mails: rows });
  });
}
