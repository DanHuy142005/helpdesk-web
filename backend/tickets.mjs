import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { transaction } from "./db.mjs";
import { upload, validateAttachments, saveAttachments } from "./attachments.mjs";
import {
  assert,
  audit,
  getTicket,
  ticketScope,
  assertAssetAccess,
  canReadConversation,
} from "./security.mjs";

export const priorities = ["Khẩn cấp", "Cao", "Trung bình", "Thấp"];
export const categories = [
  "Tài khoản & Quyền",
  "Email & Office",
  "Phần cứng",
  "Phần mềm",
  "Mạng & VPN",
  "Thiết bị ngoại vi",
  "Khác",
];
const text = (min, max) => z.string().trim().min(min).max(max);
const createSchema = z
  .object({
    title: text(5, 200),
    description: text(10, 10000),
    category: z.enum(categories),
    priority: z.enum(priorities),
    assetId: z.string().min(1).max(60).nullable().optional(),
    requesterId: z.string().uuid().optional(),
  })
  .strict();
const actionSchema = z
  .object({
    action: z.enum([
      "accept",
      "escalate",
      "assign",
      "return-to-helpdesk",
      "start",
      "wait",
      "resume",
      "resolve",
      "confirm",
      "reopen",
      "classify",
      "withdraw",
      "route",
      "take",
      "reject",
    ]),
    version: z.number().int().positive(),
    note: text(0, 10000).default(""),
    assigneeId: z.string().uuid().optional(),
    groupId: z.string().min(1).max(60).optional(),
    priority: z.enum(priorities).optional(),
    category: z.enum(categories).optional(),
    assetId: z.string().min(1).max(60).nullable().optional(),
  })
  .strict();
export const slaMinutes = { "Khẩn cấp": 15, Cao: 30, "Trung bình": 120, Thấp: 1440 };

export const ticketSelect = `SELECT t.*, r.name requester, r.email, d.name department, a.name assignee, a.role assignee_role,
  assigner.name assigned_by_name, g.name group_name, sup.name group_supervisor,
  (SELECT CASE WHEN p.auto_close_enabled AND t.status='Đã giải quyết' THEN t.resolved_at+p.auto_close_minutes*interval '1 minute' END FROM ticket_policy p WHERE p.id=true) auto_close_at,
  (SELECT count(*)::int FROM ticket_messages m WHERE m.ticket_id=t.id) comment_count,
  ast.name asset_name, ast.location, aa.name asset_owner
  FROM tickets t JOIN users r ON r.id=t.requester_id LEFT JOIN departments d ON d.id=r.department_id
  LEFT JOIN users a ON a.id=t.assignee_id LEFT JOIN assets ast ON ast.id=t.asset_id
  LEFT JOIN users assigner ON assigner.id=t.assigned_by
  LEFT JOIN support_groups g ON g.id=t.group_id
  LEFT JOIN users sup ON sup.group_id=t.group_id AND sup.role='supervisor' AND sup.active
  LEFT JOIN asset_assignments aas ON aas.asset_id=ast.id AND aas.ended_at IS NULL LEFT JOIN users aa ON aa.id=aas.user_id`;

async function event(
  client,
  ticket,
  actor,
  action,
  note,
  previous = null,
  previousAssigneeId = null,
) {
  const details = {
    from: previous,
    to: ticket.status,
    assigneeId: ticket.assignee_id,
    previousAssigneeId,
    groupId: ticket.group_id,
    note,
    priority: ticket.priority,
    category: ticket.category,
    assetId: ticket.asset_id,
    requestedPriority: ticket.requested_priority,
    requestedCategory: ticket.requested_category,
    requestedAssetId: ticket.requested_asset_id,
    classifiedBy: ticket.classified_by,
  };
  await client.query(
    `WITH history AS (
       INSERT INTO ticket_events(id,ticket_id,actor_id,action,note,from_status,to_status,assignee_id)
       VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7)
     ), audit_entry AS (
       INSERT INTO audit_log(id,actor_id,action,entity,entity_id,details)
       VALUES(gen_random_uuid(),$2,$3,'tickets',$1,$8)
     ), recipients AS (
       SELECT $9::uuid AS id
       UNION SELECT $7::uuid
       UNION SELECT id FROM users WHERE active AND (
         (role='admin' AND $3 IN ('reopen','withdraw'))
         OR (role='helpdesk' AND $3 IN ('create','return-to-helpdesk'))
         OR (role='supervisor' AND group_id=$10 AND $3='route'))
     )
     INSERT INTO notifications(id,user_id,message,ticket_id)
     SELECT gen_random_uuid(),id,$11,$1 FROM recipients WHERE id IS NOT NULL AND id IS DISTINCT FROM $2`,
    [
      ticket.id,
      actor,
      action,
      note,
      previous,
      ticket.status,
      ticket.assignee_id,
      JSON.stringify(details),
      ticket.requester_id,
      ticket.group_id,
      `${ticket.id}: ${ticket.title} — ${eventMessages[action] || ticket.status}`,
    ],
  );
}

const eventMessages = {
  create: "Yêu cầu mới chờ Helpdesk phân loại",
  route: "Helpdesk đã chuyển cho nhóm chuyên môn, chờ trưởng nhóm chia việc",
  take: "Helpdesk đã nhận xử lý",
  reject: "Helpdesk đã từ chối yêu cầu",
  assign: "Đã giao cho kỹ thuật viên xử lý",
  "return-to-helpdesk": "Trưởng nhóm trả về Helpdesk để phân loại lại",
};

export function ticketRouter(pool) {
  const router = Router();
  const messageSelect = `SELECT m.id,m.body,m.created_at,m.sender_id author_id,u.name author,u.role author_role
    FROM ticket_messages m JOIN users u ON u.id=m.sender_id WHERE m.ticket_id=$1 ORDER BY m.created_at,m.id`;
  const messageList = `(SELECT coalesce(json_agg(m ORDER BY m.created_at,m.id),'[]')
    FROM (${messageSelect}) m)`;
  router.get("/", async (req, res) => {
    const scope = ticketScope(req.user);
    const values = [...scope.values];
    const conditions = [scope.sql];
    for (const [key, column] of [
      ["status", "status"],
      ["assignee", "assignee_id"],
    ]) {
      if (typeof req.query[key] === "string" && req.query[key]) {
        values.push(req.query[key]);
        conditions.push(`t.${column}::text=$${values.length}`);
      }
    }
    if (typeof req.query.q === "string" && req.query.q) {
      values.push(`%${req.query.q.slice(0, 200)}%`);
      conditions.push(
        `(t.id ILIKE $${values.length} OR t.title ILIKE $${values.length} OR t.description ILIKE $${values.length})`,
      );
    }
    res.json(
      (
        await pool.query(
          `${ticketSelect} WHERE ${conditions.join(" AND ")} ORDER BY t.created_at DESC`,
          values,
        )
      ).rows,
    );
  });
  router.post("/", upload.array("files", 10), async (req, res) => {
    assert(["end-user", "admin"].includes(req.user.role), 403, "Bạn không có quyền tạo Ticket.");
    const input = createSchema.parse(req.body);
    const files = req.files || [];
    validateAttachments(files);
    assert(
      req.user.role !== "admin" || (input.requesterId && input.requesterId !== req.user.id),
      400,
      "Chọn End User cần tạo yêu cầu hỗ trợ.",
    );
    const ticket = await transaction(pool, async (client) => {
      let requesterId = req.user.id;
      if (input.requesterId && input.requesterId !== req.user.id) {
        assert(req.user.role === "admin", 403, "Không được tạo yêu cầu thay người khác.");
        const { rows } = await client.query(
          "SELECT id FROM users WHERE id=$1 AND active AND role='end-user'",
          [input.requesterId],
        );
        assert(rows.length, 400, "Người yêu cầu phải là End User đang hoạt động.");
        requesterId = input.requesterId;
      }
      if (input.assetId)
        await assertAssetAccess(
          client,
          { ...req.user, id: requesterId, role: "end-user" },
          input.assetId,
        );
      const { rows } = await client.query(
        `INSERT INTO tickets(title,description,category,priority,requester_id,asset_id,due_at,requested_priority,requested_category,requested_asset_id)
        VALUES($1,$2,$3,$4,$5,$6,now()+($7::int*interval '1 minute'),$4,$3,$6) RETURNING *`,
        [
          input.title,
          input.description,
          input.category,
          input.priority,
          requesterId,
          input.assetId || null,
          slaMinutes[input.priority],
        ],
      );
      await event(client, rows[0], req.user.id, "create", input.description);
      const attachments = await saveAttachments(client, req.user, "tickets", rows[0].id, files);
      return { ...rows[0], attachments };
    });
    res.status(201).json(ticket);
  });
  router.get("/:id", async (req, res) => {
    const scope = ticketScope(req.user, "t", 4);
    // Only the requester and the current handler take part in the conversation; a
    // supervisor or Admin sees the ticket but not the private chat.
    const participant = "(detail.requester_id=$2 OR detail.assignee_id=$2)";
    const { rows } = await pool.query(
      `WITH detail AS (${ticketSelect} WHERE t.id=$1 AND ${scope.sql})
       SELECT detail.*,
         CASE WHEN $3::text='technician' AND detail.assignee_id=$2 THEN
           (SELECT coalesce(json_agg(c ORDER BY c.created_at,c.id),'[]') FROM (
             SELECT c.id,c.body,c.internal,c.created_at,u.name author,u.id author_id
             FROM ticket_comments c JOIN users u ON u.id=c.author_id
             WHERE c.ticket_id=$1 AND c.internal
           ) c) ELSE '[]'::json END AS comments,
         CASE WHEN ${participant} THEN ${messageList} ELSE '[]'::json END AS messages,
         ${participant} AS can_chat,
         (SELECT coalesce(json_agg(e ORDER BY e.created_at),'[]') FROM (
            SELECT e.*,coalesce(u.name,'Hệ thống') actor,a.name assignee
            FROM ticket_events e LEFT JOIN users u ON u.id=e.actor_id
            LEFT JOIN users a ON a.id=e.assignee_id WHERE e.ticket_id=$1
          ) e) AS events,
         (SELECT coalesce(json_agg(json_build_object('id',f.id,'name',f.name,'mime',f.mime,'size',f.size)
                                   ORDER BY f.created_at),'[]')
          FROM attachments f WHERE f.ticket_id=$1) AS attachments
       FROM detail`,
      [req.params.id, req.user.id, req.user.role, ...scope.values],
    );
    assert(rows[0], 404, "Không tìm thấy Ticket hoặc bạn không có quyền truy cập.");
    res.json(rows[0]);
  });
  router.delete("/:id", async (req, res) => {
    assert(req.user.role === "admin", 403, "Chỉ Admin được xóa Ticket đã đóng.");
    const { version } = z.object({ version: z.number().int().positive() }).strict().parse(req.body);
    await transaction(pool, async (client) => {
      const ticket = await getTicket(client, req.user, req.params.id, true);
      assert(
        ticket.version === version,
        409,
        "Ticket vừa được cập nhật. Hãy tải lại trước khi thao tác.",
      );
      assert(ticket.status === "Đã đóng", 409, "Chỉ có thể xóa Ticket ở trạng thái Đã đóng.");
      // Remove Ticket-owned records in the same transaction and retain the audit trail.
      await client.query("DELETE FROM notifications WHERE ticket_id=$1", [ticket.id]);
      await client.query("DELETE FROM attachments WHERE ticket_id=$1", [ticket.id]);
      await client.query("DELETE FROM ticket_comments WHERE ticket_id=$1", [ticket.id]);
      await client.query("DELETE FROM ticket_messages WHERE ticket_id=$1", [ticket.id]);
      await client.query("DELETE FROM ticket_events WHERE ticket_id=$1", [ticket.id]);
      await client.query("DELETE FROM tickets WHERE id=$1", [ticket.id]);
      await audit(client, req.user.id, "delete", "tickets", ticket.id, {
        status: ticket.status,
        closedAt: ticket.closed_at,
      });
    });
    res.json({ ok: true });
  });
  // Who may start each action; the ticket-level checks follow in the transaction.
  const actionRoles = {
    assign: [
      ["admin", "supervisor"],
      "Chỉ trưởng nhóm hoặc Admin được giao Ticket cho kỹ thuật viên.",
    ],
    route: [["admin", "helpdesk"], "Chỉ Helpdesk hoặc Admin được gán nhóm xử lý."],
    reject: [["admin", "helpdesk"], "Chỉ Helpdesk hoặc Admin được từ chối Ticket."],
    take: [["helpdesk"], "Chỉ Helpdesk được tự nhận xử lý Ticket khi phân loại."],
    "return-to-helpdesk": [
      ["admin", "supervisor"],
      "Chỉ trưởng nhóm hoặc Admin được trả Ticket về Helpdesk.",
    ],
    withdraw: [["end-user"], "Chỉ End User được thu hồi Ticket của mình."],
    classify: [["admin", "helpdesk", "end-user"], "Bạn không được chỉnh phân loại Ticket."],
    confirm: [["end-user", "admin", "helpdesk", "supervisor", "technician"], ""],
    reopen: [["end-user", "admin", "helpdesk", "supervisor", "technician"], ""],
  };
  const performAction = (forcedAction) => async (req, res) => {
    const action = forcedAction || req.body?.action;
    if (["accept", "escalate"].includes(action))
      assert(false, 403, "Không được tự nhận hoặc phân công Ticket qua thao tác này.");
    const [roles, denied] = actionRoles[action] || [
      ["helpdesk", "technician"],
      "Bạn không có quyền xử lý Ticket.",
    ];
    assert(roles.includes(req.user.role), 403, denied);
    const input = actionSchema.parse(
      forcedAction ? { ...req.body, action: forcedAction } : req.body,
    );
    assert(
      !input.assigneeId || action === "assign",
      403,
      "Thao tác này không cho phép đổi người xử lý.",
    );
    assert(!input.groupId || action === "route", 400, "Thao tác này không đổi nhóm xử lý.");
    if (["assign", "return-to-helpdesk"].includes(action))
      assert(
        input.priority === undefined && input.category === undefined && input.assetId === undefined,
        403,
        "Phân loại do Helpdesk quyết định; thao tác này không đổi phân loại.",
      );
    const updated = await transaction(pool, async (client) => {
      const ticket = await getTicket(client, req.user, req.params.id, true).catch(async (error) => {
        // A ticket can leave a queue while someone is looking at it (another Helpdesk routed
        // it, the requester withdrew it). Someone who saw an older version gets a conflict.
        if (error.status !== 404) throw error;
        const { rows } = await client.query("SELECT version FROM tickets WHERE id=$1", [
          req.params.id,
        ]);
        assert(
          !rows[0] || rows[0].version === input.version,
          409,
          "Ticket vừa được người khác xử lý. Hãy tải lại trước khi thao tác.",
        );
        throw error;
      });
      assert(
        ticket.version === input.version,
        409,
        "Ticket vừa được cập nhật. Hãy tải lại trước khi thao tác.",
      );
      assert(
        !["Đã thu hồi", "Đã từ chối"].includes(ticket.status),
        409,
        `Ticket ${ticket.status.toLowerCase()}.`,
      );
      const previous = ticket.status;
      const previousAssigneeId = ticket.assignee_id;
      const owner = ticket.assignee_id === req.user.id;
      const helpdesk = req.user.role === "helpdesk";
      const technician = req.user.role === "technician";
      const admin = req.user.role === "admin";
      const inTriage = ticket.status === "Mới" && !ticket.assignee_id && !ticket.group_id;
      const unassigned = ticket.status === "Mới" && !ticket.assignee_id;
      const classify = async (proposal = false) => {
        assert(
          input.priority && input.category && input.assetId !== undefined,
          400,
          "Chọn đủ mức ưu tiên, loại yêu cầu và thiết bị liên quan trước khi lưu.",
        );
        // Helpdesk links only a device the requester holds or proposed; Admin any device.
        if (input.assetId && !(helpdesk && input.assetId === ticket.requested_asset_id))
          await assertAssetAccess(
            client,
            admin ? req.user : { id: ticket.requester_id, role: "end-user" },
            input.assetId,
          );
        if (proposal) {
          ticket.requested_priority = input.priority;
          ticket.requested_category = input.category;
          ticket.requested_asset_id = input.assetId || null;
        }
        if (!proposal || (!ticket.classified_by && !ticket.assignee_id)) {
          ticket.priority = input.priority;
          ticket.category = input.category;
          ticket.asset_id = input.assetId || null;
          ticket.due_at = new Date(
            new Date(ticket.created_at).getTime() + slaMinutes[input.priority] * 60000,
          );
        }
        if (!proposal) {
          ticket.classified_by = req.user.id;
          ticket.classification_confirmed_at = new Date();
        }
      };
      switch (input.action) {
        case "withdraw":
          assert(
            ticket.requester_id === req.user.id,
            403,
            "Chỉ người yêu cầu được thu hồi Ticket.",
          );
          assert(
            unassigned && !ticket.assigned_by && !ticket.accepted_at,
            409,
            "Chỉ có thể thu hồi Ticket trước khi có người nhận xử lý.",
          );
          ticket.status = "Đã thu hồi";
          break;
        case "route": {
          assert(
            admin ? unassigned : inTriage,
            409,
            "Chỉ gán nhóm cho Ticket mới đang chờ phân loại.",
          );
          assert(input.groupId, 400, "Chọn nhóm chuyên môn xử lý.");
          const group = (
            await client.query("SELECT id,name FROM support_groups WHERE id=$1", [input.groupId])
          ).rows[0];
          assert(group, 400, "Nhóm chuyên môn không tồn tại.");
          await classify();
          ticket.group_id = group.id;
          ticket.routed_by = req.user.id;
          input.note = `Gán cho nhóm ${group.name}.` + (input.note ? " " + input.note : "");
          break;
        }
        case "take":
          assert(inTriage, 409, "Chỉ nhận xử lý Ticket đang chờ phân loại.");
          await classify();
          ticket.assignee_id = req.user.id;
          ticket.assigned_by = req.user.id;
          ticket.status = "Đang xử lý";
          ticket.accepted_at ||= new Date();
          break;
        case "reject":
          assert(admin ? unassigned : inTriage, 409, "Chỉ từ chối Ticket mới chưa có người xử lý.");
          assert(input.note.length >= 10, 400, "Nhập lý do từ chối ít nhất 10 ký tự.");
          ticket.status = "Đã từ chối";
          ticket.closed_at = new Date();
          break;
        case "assign": {
          assert(
            !["Đã giải quyết", "Đã đóng"].includes(ticket.status),
            409,
            "Không thể giao Ticket đã giải quyết hoặc đã đóng.",
          );
          assert(
            admin || ticket.group_id === req.user.group_id,
            403,
            "Ticket không thuộc nhóm của bạn.",
          );
          assert(
            ticket.classified_by,
            409,
            "Ticket chưa được Helpdesk phân loại. Hãy phân loại và gán nhóm trước.",
          );
          assert(input.assigneeId, 400, "Chọn kỹ thuật viên xử lý.");
          const { rows } = await client.query(
            "SELECT id,group_id FROM users WHERE id=$1 AND role='technician' AND active FOR SHARE",
            [input.assigneeId],
          );
          assert(rows.length, 400, "Người nhận phải là kỹ thuật viên đang hoạt động.");
          assert(
            rows[0].group_id && (!ticket.group_id || rows[0].group_id === ticket.group_id),
            400,
            "Kỹ thuật viên phải thuộc nhóm đang phụ trách Ticket.",
          );
          assert(
            ticket.assignee_id !== input.assigneeId,
            409,
            "Ticket đã được giao cho kỹ thuật viên này.",
          );
          ticket.group_id = rows[0].group_id;
          ticket.assignee_id = input.assigneeId;
          ticket.assigned_by = req.user.id;
          ticket.status = "Đang xử lý";
          ticket.accepted_at ||= new Date();
          break;
        }
        case "return-to-helpdesk":
          assert(
            admin || (ticket.group_id && ticket.group_id === req.user.group_id),
            403,
            "Ticket không thuộc nhóm của bạn.",
          );
          assert(
            ticket.group_id && ["Mới", "Đang xử lý", "Chờ phản hồi"].includes(ticket.status),
            409,
            "Chỉ trả về Helpdesk Ticket của nhóm chưa được giải quyết.",
          );
          assert(input.note.length >= 10, 400, "Nhập lý do trả về ít nhất 10 ký tự.");
          ticket.group_id = null;
          ticket.assignee_id = null;
          ticket.status = "Mới";
          ticket.solution = "";
          ticket.resolved_at = null;
          ticket.sla_alert_due_at = null;
          ticket.sla_alert_assignee_id = null;
          ticket.sla_admin_alert_due_at = null;
          break;
        case "start":
          assert(
            (technician || helpdesk) && owner && ticket.status === "Mới",
            409,
            "Ticket không ở trạng thái được tiếp nhận.",
          );
          ticket.status = "Đang xử lý";
          break;
        case "wait":
          assert(
            (helpdesk || technician) && owner && ticket.status === "Đang xử lý",
            403,
            "Không thể tạm dừng Ticket này.",
          );
          assert(input.note.length >= 5, 400, "Nhập lý do tạm chờ.");
          ticket.status = "Chờ phản hồi";
          break;
        case "resume":
          assert(
            (helpdesk || technician) && owner && ticket.status === "Chờ phản hồi",
            403,
            "Không thể tiếp tục Ticket này.",
          );
          ticket.status = "Đang xử lý";
          break;
        case "resolve":
          assert(
            (helpdesk || technician) &&
              owner &&
              ["Đang xử lý", "Chờ phản hồi"].includes(ticket.status),
            403,
            "Chỉ người đang xử lý được ghi kết quả.",
          );
          assert(input.note.length >= 10, 400, "Mô tả kết quả xử lý ít nhất 10 ký tự.");
          ticket.solution = input.note;
          ticket.status = "Đã giải quyết";
          ticket.resolved_at = new Date();
          break;
        case "confirm":
          assert(
            ticket.requester_id === req.user.id && ticket.status === "Đã giải quyết",
            403,
            "Chỉ người gửi được xác nhận kết quả.",
          );
          ticket.status = "Đã đóng";
          ticket.closed_at = new Date();
          ticket.closed_automatically = false;
          break;
        case "reopen":
          assert(
            ticket.requester_id === req.user.id && ticket.status === "Đã giải quyết",
            403,
            "Chỉ người gửi được yêu cầu xử lý tiếp khi chờ xác nhận.",
          );
          assert(input.note.length >= 10, 400, "Mô tả vấn đề còn tồn tại ít nhất 10 ký tự.");
          ticket.status = "Đang xử lý";
          ticket.resolved_at = null;
          ticket.solution = "";
          ticket.sla_alert_due_at = null;
          ticket.sla_alert_assignee_id = null;
          ticket.sla_admin_alert_due_at = null;
          break;
        case "classify":
          assert(ticket.status !== "Đã đóng", 409, "Ticket đã đóng.");
          if (req.user.role === "end-user")
            assert(
              ticket.requester_id === req.user.id,
              403,
              "Không được chỉnh Ticket của người khác.",
            );
          if (helpdesk)
            assert(
              inTriage || owner,
              409,
              "Chỉ phân loại Ticket đang chờ phân loại hoặc bạn đang xử lý.",
            );
          await classify(req.user.role === "end-user");
          break;
      }
      const { rows } = await client.query(
        `UPDATE tickets SET status=$2,assignee_id=$3,solution=$4,accepted_at=$5,resolved_at=$6,closed_at=$7,
        priority=$8,category=$9,asset_id=$10,due_at=$11,queue_role=$12,assigned_by=$13,
        requested_priority=$14,requested_category=$15,requested_asset_id=$16,classified_by=$17,classification_confirmed_at=$18,
        closed_automatically=$19,sla_alert_due_at=$20,sla_alert_assignee_id=$21,group_id=$22,routed_by=$23,
        sla_admin_alert_due_at=$24,updated_at=now(),version=version+1 WHERE id=$1 RETURNING *`,
        [
          ticket.id,
          ticket.status,
          ticket.assignee_id,
          ticket.solution,
          ticket.accepted_at,
          ticket.resolved_at,
          ticket.closed_at,
          ticket.priority,
          ticket.category,
          ticket.asset_id,
          ticket.due_at,
          ticket.queue_role,
          ticket.assigned_by,
          ticket.requested_priority,
          ticket.requested_category,
          ticket.requested_asset_id,
          ticket.classified_by,
          ticket.classification_confirmed_at,
          ticket.closed_automatically,
          ticket.sla_alert_due_at,
          ticket.sla_alert_assignee_id,
          ticket.group_id,
          ticket.routed_by,
          ticket.sla_admin_alert_due_at,
        ],
      );
      await event(
        client,
        rows[0],
        req.user.id,
        input.action,
        input.note,
        previous,
        previousAssigneeId,
      );
      return rows[0];
    });
    res.json(updated);
  };
  router.post("/:id/actions", performAction());
  router.post("/:id/assign", performAction("assign"));
  router.post("/:id/return-to-helpdesk", performAction("return-to-helpdesk"));

  router.get("/:id/messages", async (req, res) => {
    const ticket = await getTicket(pool, req.user, req.params.id);
    assert(
      canReadConversation(req.user, ticket),
      403,
      "Bạn không có quyền đọc hội thoại Ticket này.",
    );
    res.json((await pool.query(`SELECT ${messageList} AS messages`, [ticket.id])).rows[0].messages);
  });
  const sendMessage =
    (legacy = false) =>
    async (req, res) => {
      const input = z
        .object({ body: text(1, 10000), internal: z.boolean().default(false) })
        .strict()
        .parse(req.body);
      assert(legacy || !input.internal, 400, "Tin nhắn hội thoại không phải ghi chú nội bộ.");
      const message = await transaction(pool, async (client) => {
        const ticket = await getTicket(client, req.user, req.params.id, true);
        assert(
          canReadConversation(req.user, ticket),
          403,
          "Chỉ người yêu cầu và người đang xử lý được tham gia hội thoại.",
        );
        assert(
          !["Đã đóng", "Đã thu hồi", "Đã từ chối"].includes(ticket.status),
          409,
          "Ticket đã đóng, đã thu hồi hoặc đã bị từ chối.",
        );
        assert(
          ticket.assignee_id,
          409,
          "Ticket đang chờ phân loại hoặc chờ trưởng nhóm chia việc.",
        );
        assert(
          !input.internal || req.user.role === "technician",
          403,
          "Không được tạo ghi chú nội bộ.",
        );
        const insert = input.internal
          ? `INSERT INTO ticket_comments(id,ticket_id,author_id,body,internal)
             VALUES(gen_random_uuid(),$1,$2,$3,true) RETURNING id,body,created_at,author_id`
          : `INSERT INTO ticket_messages(id,ticket_id,sender_id,body)
             VALUES(gen_random_uuid(),$1,$2,$3) RETURNING id,body,created_at,sender_id AS author_id`;
        // Record the audit and notification with the message. The audit has no conversation content.
        const saved = (
          await client.query(
            `WITH saved AS (${insert}), audit_entry AS (
               INSERT INTO audit_log(id,actor_id,action,entity,entity_id,details)
               SELECT gen_random_uuid(),$2,$4,'tickets',$1,
                 jsonb_build_object('messageId',id,'internal',$5::boolean)
               FROM saved
             ), notified AS (
               INSERT INTO notifications(id,user_id,message,ticket_id)
               SELECT gen_random_uuid(),id,$6,$1
               FROM (SELECT $7::uuid AS id UNION SELECT $8::uuid) recipients
               WHERE NOT $5::boolean AND id IS NOT NULL AND id<>$2
             )
             SELECT * FROM saved`,
            [
              ticket.id,
              req.user.id,
              input.body,
              input.internal ? "comment" : "message",
              input.internal,
              `${ticket.id}: có phản hồi mới`,
              ticket.requester_id,
              ticket.assignee_id,
            ],
          )
        ).rows[0];
        if (!input.internal && req.user.role === "end-user" && ticket.status === "Chờ phản hồi") {
          const updated = (
            await client.query(
              "UPDATE tickets SET status='Đang xử lý',updated_at=now(),version=version+1 WHERE id=$1 RETURNING *",
              [ticket.id],
            )
          ).rows[0];
          await event(
            client,
            updated,
            req.user.id,
            "information-received",
            "Người yêu cầu đã bổ sung thông tin qua hội thoại.",
            ticket.status,
            ticket.assignee_id,
          );
        }
        return { ...saved, author: req.user.name, author_role: req.user.role };
      });
      res.status(201).json(input.internal ? { ok: true } : { ok: true, message });
    };
  router.post("/:id/messages", sendMessage());
  router.post("/:id/comments", sendMessage(true));
  router.post("/:id/feedback", async (req, res) => {
    const input = z
      .object({ rating: z.number().int().min(1).max(5), comment: text(0, 2000).default("") })
      .strict()
      .parse(req.body);
    await transaction(pool, async (client) => {
      const ticket = await getTicket(client, req.user, req.params.id, true);
      assert(
        ticket.requester_id === req.user.id && ticket.status === "Đã đóng",
        403,
        "Chỉ đánh giá yêu cầu của bạn đã xác nhận đóng.",
      );
      assert(ticket.rating === null, 409, "Ticket đã được đánh giá.");
      await client.query(
        "UPDATE tickets SET rating=$2,feedback=$3,updated_at=now(),version=version+1 WHERE id=$1",
        [ticket.id, input.rating, input.comment],
      );
      await audit(client, req.user.id, "feedback", "tickets", ticket.id, { rating: input.rating });
    });
    res.status(201).json({ ok: true });
  });
  return router;
}
