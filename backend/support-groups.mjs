import { randomUUID } from "node:crypto";
import { hashPassword } from "./security.mjs";

// One supervisor per group; the demo technicians are spread over the three groups by
// their speciality. Existing accounts are never overwritten.
export const groupSupervisors = [
  ["mang", "NV-SV1", "Vũ Minh Khang", "supervisor.mang", "Trưởng nhóm Mạng"],
  ["phan-cung", "NV-SV2", "Hoàng Thị Lan", "supervisor.phancung", "Trưởng nhóm Phần cứng"],
  ["phan-mem", "NV-SV3", "Lê Quang Vinh", "supervisor.phanmem", "Trưởng nhóm Phần mềm"],
];
const technicianGroups = [
  ["NV-003", "phan-mem"],
  ["NV-005", "mang"],
  ["NV-125", "phan-cung"],
];

/**
 * Add the supervisor accounts, place the demo technicians in their groups and give the
 * open tickets they already handle to that group. Safe to run more than once.
 * Returns the accounts that were created, with their sign-in email.
 */
export async function ensureSupportGroups(client, { password }) {
  const created = [];
  const hash = password ? await hashPassword(password) : null;
  for (const [group, code, name, email, position] of groupSupervisors) {
    const taken = await client.query(
      "SELECT 1 FROM users WHERE (role='supervisor' AND group_id=$1 AND active) OR code=$2 OR email=$3",
      [group, code, email + "@nexdesk.local"],
    );
    if (taken.rowCount || !hash) continue;
    const id = randomUUID();
    await client.query(
      `INSERT INTO users(id,code,name,email,password_hash,role,department_id,position,group_id)
       VALUES($1,$2,$3,$4,$5,'supervisor',(SELECT id FROM departments WHERE id='IT'),$6,$7)`,
      [id, code, name, email + "@nexdesk.local", hash, position, group],
    );
    created.push({ id, code, name, email: email + "@nexdesk.local", role: "supervisor", group });
  }
  for (const [code, group] of technicianGroups)
    await client.query(
      "UPDATE users SET group_id=$2 WHERE code=$1 AND role='technician' AND group_id IS NULL",
      [code, group],
    );
  // Any other technician without a group joins the group matching their title, else software.
  await client.query(
    `UPDATE users SET group_id = CASE
       WHEN position ILIKE '%mạng%' THEN 'mang'
       WHEN position ILIKE '%thiết bị%' OR position ILIKE '%phần cứng%' THEN 'phan-cung'
       ELSE 'phan-mem' END
     WHERE role='technician' AND group_id IS NULL`,
  );
  await client.query(
    `UPDATE tickets t SET group_id=u.group_id FROM users u
     WHERE u.id=t.assignee_id AND u.role='technician' AND t.group_id IS NULL`,
  );
  return created;
}
