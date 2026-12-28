import { ticketScope, publicUser } from "./security.mjs";
import { ticketSelect } from "./tickets.mjs";
import { APP_TIME_ZONE } from "./time.mjs";

export async function workspace(pool, user, range = {}) {
  const scope = ticketScope(user);
  const values = [...scope.values];
  let filter = scope.sql;
  if (range.from) {
    values.push(range.from);
    filter += ` AND t.created_at >= ($${values.length}::date::timestamp AT TIME ZONE '${APP_TIME_ZONE}')`;
  }
  if (range.to) {
    values.push(range.to);
    filter += ` AND t.created_at < (($${values.length}::date + 1)::timestamp AT TIME ZONE '${APP_TIME_ZONE}')`;
  }
  // Staff see the people and devices behind the tickets in their scope.
  const inScope = (column, offset) =>
    `EXISTS(SELECT 1 FROM tickets t WHERE t.${column} AND ${ticketScope(user, "t", offset).sql})`;
  const [
    tickets,
    users,
    departments,
    assets,
    software,
    documents,
    notifications,
    audits,
    events,
    groups,
  ] = await Promise.all([
    pool.query(`${ticketSelect} WHERE ${filter} ORDER BY t.created_at DESC`, values),
    pool.query(
      `SELECT u.id,u.code,u.name,u.email,u.role,u.department_id,u.position,u.active,d.name department,
      u.group_id,g.name group_name,
      CASE WHEN $1='admin' OR u.id=$2 THEN u.phone ELSE NULL END phone,
      (SELECT count(*)::int FROM asset_assignments aa WHERE aa.user_id=u.id AND aa.ended_at IS NULL) devices,
      (SELECT count(*)::int FROM tickets t WHERE t.assignee_id=u.id
         AND t.status IN ('Mới','Đang xử lý','Chờ phản hồi')) open_load
      FROM users u LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN support_groups g ON g.id=u.group_id
      WHERE $1='admin' OR u.id=$2
        OR ($1='supervisor' AND u.group_id IS NOT NULL AND u.group_id=$3 AND u.role='technician')
        OR ($1<>'end-user' AND ${inScope("requester_id=u.id", 4)}) ORDER BY u.code`,
      [user.role, user.id, user.group_id || null, ...scope.values],
    ),
    pool.query(
      `SELECT d.*, (SELECT count(*)::int FROM users u WHERE u.department_id=d.id) staff,
      (SELECT count(*)::int FROM tickets t JOIN users u ON u.id=t.requester_id WHERE u.department_id=d.id AND t.status NOT IN ('Đã đóng','Đã giải quyết','Đã thu hồi')) open_tickets,
      (SELECT count(*)::int FROM asset_assignments a WHERE a.department_id=d.id AND a.ended_at IS NULL) assets,
      (SELECT round(avg(t.rating)*20)::int FROM tickets t JOIN users u ON u.id=t.requester_id WHERE u.department_id=d.id) satisfaction
      FROM departments d WHERE $1='admin' ORDER BY d.name`,
      [user.role],
    ),
    pool.query(
      `SELECT a.*,u.name owner,aa.user_id owner_id,d.name department FROM assets a
      LEFT JOIN asset_assignments aa ON aa.asset_id=a.id AND aa.ended_at IS NULL LEFT JOIN users u ON u.id=aa.user_id LEFT JOIN departments d ON d.id=aa.department_id
      WHERE $1='admin' OR aa.user_id=$2 OR ($1<>'end-user' AND ${inScope("asset_id=a.id", 3)}) ORDER BY a.id`,
      [user.role, user.id, ...scope.values],
    ),
    user.role === "admin"
      ? pool.query(`SELECT s.*,(SELECT count(*)::int FROM software_installations i WHERE i.software_id=s.id) used,
      coalesce((SELECT json_agg(i.asset_id) FROM software_installations i WHERE i.software_id=s.id),'[]') installations FROM software s ORDER BY s.name`)
      : Promise.resolve({ rows: [] }),
    pool.query(
      `SELECT d.id,d.title,d.category,d.content,split_part(d.access_level,'_',2) visibility,
      d.access_level IN ('published_public','published_internal') published,d.author_id,d.views,d.updated_at,u.name owner,
      octet_length(d.content)::int + coalesce((SELECT sum(size) FROM attachments a WHERE a.document_id=d.id),0)::int bytes
      FROM documents d JOIN users u ON u.id=d.author_id
      WHERE $1='admin' OR d.access_level='published_public' OR ($1<>'end-user' AND (d.access_level='published_internal' OR d.author_id=$2)) ORDER BY d.updated_at DESC`,
      [user.role, user.id],
    ),
    pool.query(
      `SELECT n.id,n.message,n.ticket_id,n.read_at,n.created_at FROM notifications n WHERE n.user_id=$1
          AND (n.ticket_id IS NULL OR EXISTS(SELECT 1 FROM tickets t WHERE t.id=n.ticket_id AND ${ticketScope(user, "t", 2).sql}))
          ORDER BY n.created_at DESC LIMIT 100`,
      [user.id, ...scope.values],
    ),
    user.role === "admin"
      ? pool.query(
          "SELECT a.*,u.name actor FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 300",
        )
      : Promise.resolve({ rows: [] }),
    pool.query(
      `SELECT e.*,COALESCE(u.name,'Hệ thống') actor,a.name assignee FROM ticket_events e JOIN tickets t ON t.id=e.ticket_id LEFT JOIN users u ON u.id=e.actor_id LEFT JOIN users a ON a.id=e.assignee_id WHERE ${scope.sql} ORDER BY e.created_at DESC LIMIT 500`,
      scope.values,
    ),
    user.role === "end-user"
      ? Promise.resolve({ rows: [] })
      : pool.query(
          `SELECT g.id,g.name,s.id supervisor_id,s.name supervisor,
          (SELECT count(*)::int FROM users u WHERE u.group_id=g.id AND u.role='technician' AND u.active) technicians,
          (SELECT count(*)::int FROM tickets t WHERE t.group_id=g.id
             AND t.status IN ('Mới','Đang xử lý','Chờ phản hồi')) open_tickets
          FROM support_groups g
          LEFT JOIN users s ON s.group_id=g.id AND s.role='supervisor' AND s.active ORDER BY g.name`,
        ),
  ]);
  return {
    user: publicUser(user),
    tickets: tickets.rows,
    users: users.rows,
    departments: departments.rows,
    assets: assets.rows.map((asset) => ({ ...asset, version: asset.updated_at.getTime() })),
    software: software.rows,
    documents: documents.rows,
    notifications: notifications.rows,
    audits: audits.rows,
    events: events.rows,
    groups: groups.rows,
    serverTime: new Date().toISOString(),
  };
}
