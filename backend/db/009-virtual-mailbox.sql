-- Virtual mailbox: OTP emails are stored here instead of being sent, for demos without SMS.
CREATE TABLE IF NOT EXISTS virtual_mails (
  id uuid PRIMARY KEY,
  recipient text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS virtual_mails_recipient_idx ON virtual_mails(recipient, created_at DESC);
-- Supabase publishes the public schema through its Data API: with RLS on and no policy,
-- only the backend (table owner) can read these codes.
ALTER TABLE virtual_mails ENABLE ROW LEVEL SECURITY;
