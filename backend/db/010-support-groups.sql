-- Medium-scale routing: Helpdesk triages a ticket to a support group, and the group's
-- supervisor assigns it to one of the group's technicians.
CREATE TABLE IF NOT EXISTS support_groups (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE
);
INSERT INTO support_groups(id, name) VALUES
  ('mang', 'Mạng'),
  ('phan-cung', 'Phần cứng'),
  ('phan-mem', 'Phần mềm')
ON CONFLICT (id) DO NOTHING;
-- Supabase publishes the public schema through its Data API: only the backend reads it.
ALTER TABLE support_groups ENABLE ROW LEVEL SECURITY;

ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin', 'helpdesk', 'supervisor', 'technician', 'end-user'));
ALTER TABLE users ADD COLUMN group_id text REFERENCES support_groups(id);
-- Only technicians and supervisors belong to a group.
ALTER TABLE users ADD CONSTRAINT users_group_role
  CHECK (group_id IS NULL OR role IN ('technician', 'supervisor'));
-- One active supervisor per group.
CREATE UNIQUE INDEX users_one_supervisor_per_group ON users(group_id)
  WHERE role = 'supervisor' AND active;

ALTER TABLE tickets ADD COLUMN group_id text REFERENCES support_groups(id);
ALTER TABLE tickets ADD COLUMN routed_by uuid REFERENCES users(id);
-- The second escalation step (Admin) is sent once per deadline, like the first.
ALTER TABLE tickets ADD COLUMN sla_admin_alert_due_at timestamptz;
CREATE INDEX tickets_group_idx ON tickets(group_id, status);

ALTER TABLE tickets DROP CONSTRAINT tickets_status_check;
ALTER TABLE tickets ADD CONSTRAINT tickets_status_check
  CHECK (status IN ('Mới', 'Đang xử lý', 'Chờ phản hồi', 'Đã chuyển', 'Đã giải quyết', 'Đã đóng',
                    'Đã thu hồi', 'Đã từ chối'));

-- The old "returned to the Helpdesk queue" marker is replaced by the Helpdesk triage queue:
-- every new, unassigned ticket without a group waits there.
UPDATE tickets SET queue_role = NULL WHERE queue_role IS NOT NULL;

-- Tickets already overdue before this upgrade were reported under the old rule; mark both
-- escalation steps as sent so the upgrade does not flood Admin with historical alerts.
UPDATE tickets SET sla_alert_due_at = due_at, sla_admin_alert_due_at = due_at
WHERE due_at < now() AND status NOT IN ('Đã giải quyết', 'Đã đóng', 'Đã thu hồi');
