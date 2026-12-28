import { randomInt } from "node:crypto";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { transaction } from "./db.mjs";
import { assert, newToken, tokenHash } from "./security.mjs";
import { phoneSchema, maskPhone } from "./phone.mjs";
import { deliverVirtualMail, mailboxEnabled } from "./mailbox.mjs";

// How the code reaches the user, in order of preference:
// - "sms": a configured SMS gateway; the code is random.
// - "mailbox": the virtual mailbox (VIRTUAL_MAILBOX=on); the code is random.
// - "fixed": a local machine with neither; the code is always 123456 so the team can test.
// In production a fixed code would let anyone who knows a phone number take over the
// account, so there, with neither channel, recovery is off and the Admin resets passwords.
const localCode = "123456";
const production = () => process.env.NODE_ENV === "production";
function deliveryMode() {
  if (process.env.SMS_WEBHOOK_URL) return "sms";
  if (mailboxEnabled()) return "mailbox";
  return production() ? null : "fixed";
}
const newCode = (mode) =>
  mode === "fixed" ? localCode : String(randomInt(0, 1000000)).padStart(6, "0");
async function sendCode(phone, code) {
  if (!process.env.SMS_WEBHOOK_URL) return false;
  const response = await fetch(process.env.SMS_WEBHOOK_URL, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      ...(process.env.SMS_API_KEY ? { Authorization: "Bearer " + process.env.SMS_API_KEY } : {}),
    },
    body: JSON.stringify({
      phone,
      message: `Ma xac minh NexDesk cua ban la ${code}. Ma co hieu luc trong 5 phut.`,
    }),
  });
  assert(response.ok, 503, "Chưa gửi được mã xác minh. Vui lòng thử lại sau.");
  return true;
}
const cooldownMessage = "Mã vừa được gửi. Vui lòng dùng mã đó, hoặc chờ 60 giây để yêu cầu mã mới.";
// Numbers without an account get the same 60-second cooldown as real ones, so a 429
// never reveals which numbers have accounts. Real accounts are tracked in the database.
const unknownRequests = new Map();
function unknownCooldown(phone) {
  const now = Date.now();
  for (const [key, at] of unknownRequests) if (now - at >= 60000) unknownRequests.delete(key);
  if (unknownRequests.has(phone)) return true;
  if (unknownRequests.size < 10000) unknownRequests.set(phone, now);
  return false;
}
export function mountOtpRoutes(app, pool) {
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút." },
  });
  app.post("/api/auth/password/otp/request", limit, async (req, res) => {
    const { phone } = z.object({ phone: phoneSchema }).strict().parse(req.body);
    const mode = deliveryMode();
    assert(
      mode,
      503,
      "Chức năng quên mật khẩu đang tắt. Vui lòng liên hệ Admin để đặt lại mật khẩu.",
    );
    const requestId = newToken(),
      code = newCode(mode);
    const user = (
      await pool.query(
        "SELECT id,phone,password_hash,email,name FROM users WHERE phone=$1 AND active",
        [phone],
      )
    ).rows[0];
    if (!user) assert(!unknownCooldown(phone), 429, cooldownMessage);
    if (user) {
      const issued = await transaction(pool, async (client) => {
        const current = (
          await client.query(
            "SELECT id,phone,password_hash,active FROM users WHERE id=$1 FOR UPDATE",
            [user.id],
          )
        ).rows[0];
        assert(
          current?.active && current.phone === phone,
          400,
          "Thông tin xác minh không còn hợp lệ.",
        );
        const prior = (
          await client.query("SELECT created_at FROM password_reset_otps WHERE user_id=$1", [
            user.id,
          ])
        ).rows[0];
        // Too soon: say so instead of handing out a request id that can never be verified.
        assert(
          !prior || Date.now() - new Date(prior.created_at).getTime() >= 60000,
          429,
          cooldownMessage,
        );
        await client.query("DELETE FROM password_reset_otps WHERE user_id=$1", [user.id]);
        await client.query(
          "INSERT INTO password_reset_otps(token_hash,user_id,phone,otp_hash,password_fingerprint,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '5 minutes')",
          [
            tokenHash(requestId),
            user.id,
            phone,
            tokenHash(requestId + code),
            tokenHash(current.password_hash),
          ],
        );
        if (mode === "mailbox")
          await deliverVirtualMail(client, {
            recipient: user.email,
            subject: "Mã xác minh đặt lại mật khẩu NexDesk",
            body: `Xin chào ${user.name},\n\nMã xác minh đặt lại mật khẩu của bạn là: ${code}\n\nMã có hiệu lực trong 5 phút và chỉ dùng được một lần. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua thư này.`,
          });
        return true;
      });
      if (issued) {
        try {
          await sendCode(phone, code);
        } catch {
          await pool.query("DELETE FROM password_reset_otps WHERE token_hash=$1", [
            tokenHash(requestId),
          ]);
          assert(false, 503, "Chưa gửi được mã xác minh. Vui lòng thử lại sau.");
        }
      }
    }
    res.json({
      requestId,
      phone: maskPhone(phone),
      expiresIn: 300,
      delivery: mode,
    });
  });
  app.post("/api/auth/password/otp/verify", limit, async (req, res) => {
    const input = z
      .object({ requestId: z.string().regex(/^[a-f0-9]{64}$/), otp: z.string().regex(/^\d{6}$/) })
      .strict()
      .parse(req.body);
    const result = await transaction(pool, async (client) => {
      const initial = (
        await client.query("SELECT user_id FROM password_reset_otps WHERE token_hash=$1", [
          tokenHash(input.requestId),
        ])
      ).rows[0];
      if (!initial) return null;
      const user = (
        await client.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [initial.user_id])
      ).rows[0];
      const request = (
        await client.query("SELECT * FROM password_reset_otps WHERE token_hash=$1 FOR UPDATE", [
          tokenHash(input.requestId),
        ])
      ).rows[0];
      if (
        !request ||
        !user?.active ||
        user.phone !== request.phone ||
        request.verified_at ||
        new Date(request.expires_at) <= new Date() ||
        request.attempts >= 5 ||
        request.password_fingerprint !== tokenHash(user.password_hash)
      )
        return null;
      if (request.otp_hash !== tokenHash(input.requestId + input.otp)) {
        await client.query(
          "UPDATE password_reset_otps SET attempts=attempts+1 WHERE token_hash=$1",
          [request.token_hash],
        );
        return null;
      }
      const challenge = newToken();
      await client.query("UPDATE password_reset_otps SET verified_at=now() WHERE token_hash=$1", [
        request.token_hash,
      ]);
      await client.query("DELETE FROM password_reset_challenges WHERE user_id=$1", [user.id]);
      await client.query(
        "INSERT INTO password_reset_challenges(token_hash,user_id,password_fingerprint,phone,expires_at) VALUES($1,$2,$3,$4,now()+interval '5 minutes')",
        [tokenHash(challenge), user.id, tokenHash(user.password_hash), user.phone],
      );
      return { challenge, email: user.email };
    });
    assert(result, 400, "Mã OTP không đúng hoặc đã hết hiệu lực. Vui lòng yêu cầu mã mới khi cần.");
    // The OTP proves the visitor owns the account, so name it: this avoids resetting one
    // account and then signing in to another.
    res.json({ challenge: result.challenge, email: result.email, expiresIn: 300 });
  });
}
