import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useWorkspace, useWrite } from "../api/client";
import { useActions } from "../api/Actions";
import { categories } from "../api/data";
import type { ApiTicket } from "../api/types";
import { isFinalTicketStatus } from "../lib/ticket";
import { Field } from "./Field";

const inTriage = (ticket: ApiTicket) =>
  ticket.status === "Mới" && !ticket.assignee_id && !ticket.group_id;

/**
 * Classification of a ticket.
 * - Helpdesk (or Admin) triages a new ticket: handle it personally, route it to a support
 *   group, or reject it. Helpdesk also corrects the classification of a ticket it handles.
 * - End User updates the proposal; the decided priority and SLA stay with the Helpdesk.
 */
export function TicketClassification({ ticket }: { ticket: ApiTicket }) {
  const { data: workspace } = useWorkspace(),
    write = useWrite(),
    actions = useActions();
  const [pending, setPending] = useState(false);
  const [group, setGroup] = useState("");
  const [reason, setReason] = useState("");
  if (!workspace || isFinalTicketStatus(ticket.status)) return null;
  const role = workspace.user.role;
  const requester = role === "end-user";
  const triage = ["helpdesk", "admin"].includes(role) && inTriage(ticket);
  const canClassify =
    requester ||
    role === "admin" ||
    (role === "helpdesk" && (triage || ticket.assignee_id === workspace.user.id));
  if (!canClassify) return null;
  const decided = !requester && !!ticket.classified_by;
  const assets = workspace.assets.filter(
    (asset) =>
      role === "admin" ||
      asset.owner_id === ticket.requester_id ||
      asset.id === ticket.requested_asset_id,
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const action =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") || "classify";
    if (action === "route" && !group) {
      toast.error("Chọn nhóm chuyên môn.");
      return;
    }
    if (action === "reject" && reason.trim().length < 10) {
      toast.error("Nhập lý do từ chối ít nhất 10 ký tự.");
      return;
    }
    setPending(true);
    try {
      await write(`/tickets/${ticket.id}/actions`, {
        action,
        version: ticket.version,
        ...(action === "reject"
          ? { note: reason }
          : {
              priority: form.get("priority"),
              category: form.get("category"),
              assetId: form.get("assetId") === "none" ? null : form.get("assetId"),
              ...(action === "route" ? { groupId: group } : {}),
            }),
      });
      const groupName = workspace?.groups.find((g) => g.id === group)?.name;
      if (action === "route")
        actions.notify(
          "Đã gán nhóm",
          `${ticket.id} đã chuyển cho nhóm ${groupName}. Trưởng nhóm sẽ chia việc cho kỹ thuật viên.`,
        );
      else if (action === "take")
        actions.notify("Đã nhận xử lý", `${ticket.id} đã vào danh sách Ticket của bạn.`);
      else if (action === "reject") toast.success("Đã từ chối yêu cầu và báo cho người gửi.");
      else toast.success(requester ? "Đã cập nhật thông tin đề xuất." : "Đã lưu phân loại.");
    } catch {
      // useWrite already shows the error; keep the form open for a retry.
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border p-4">
      <h3 className="font-bold">
        {triage ? "Phân loại Ticket mới" : requester ? "Thông tin yêu cầu" : "Phân loại"}
      </h3>
      <p className="text-sm text-muted-foreground">
        {requester
          ? "Bạn có thể cập nhật thông tin đề xuất. Mức ưu tiên xử lý và SLA được áp dụng theo quyết định của Helpdesk."
          : `End User đề xuất: ${ticket.requested_priority} · ${ticket.requested_category} · ${ticket.requested_asset_id || "Không liên quan thiết bị"}. Chọn đủ ba mục để xác nhận.`}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Mức ưu tiên">
          <select
            name="priority"
            aria-label="Mức ưu tiên"
            required
            className="field"
            defaultValue={requester ? ticket.requested_priority : decided ? ticket.priority : ""}
          >
            <option value="" disabled>
              Chọn mức ưu tiên
            </option>
            {["Khẩn cấp", "Cao", "Trung bình", "Thấp"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="Loại yêu cầu">
          <select
            name="category"
            aria-label="Loại yêu cầu"
            required
            className="field"
            defaultValue={requester ? ticket.requested_category : decided ? ticket.category : ""}
          >
            <option value="" disabled>
              Chọn loại yêu cầu
            </option>
            {categories.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="Thiết bị liên quan">
          <select
            name="assetId"
            aria-label="Thiết bị liên quan"
            required
            className="field"
            defaultValue={
              requester
                ? ticket.requested_asset_id || "none"
                : decided
                  ? ticket.asset_id || "none"
                  : ""
            }
          >
            <option value="" disabled>
              Chọn thiết bị liên quan
            </option>
            <option value="none">Không liên quan thiết bị</option>
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.id} · {asset.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {triage && (
        <Field label="Nhóm chuyên môn" hint="Trưởng nhóm sẽ giao cho một kỹ thuật viên trong nhóm.">
          <select
            aria-label="Nhóm chuyên môn"
            className="field"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            <option value="">Chọn nhóm</option>
            {workspace.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} · Trưởng nhóm {g.supervisor || "chưa có"} · {g.open_tickets} Ticket đang mở
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="flex flex-wrap gap-3">
        {triage ? (
          <>
            <Button variant="brand" value="route" disabled={pending || !group}>
              Gán nhóm
            </Button>
            {role === "helpdesk" && (
              <Button variant="outline" value="take" disabled={pending}>
                Tự xử lý luôn
              </Button>
            )}
          </>
        ) : (
          <Button variant="outline" value="classify" disabled={pending}>
            Lưu phân loại
          </Button>
        )}
      </div>
      {triage && (
        <div className="space-y-3 border-t pt-4">
          <Field
            label="Lý do từ chối / hủy"
            hint="Dùng khi yêu cầu trùng, sai nội dung hoặc người dùng đã báo hủy."
          >
            <textarea
              aria-label="Lý do từ chối"
              rows={2}
              maxLength={10000}
              className="field h-auto py-3"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Button
            variant="outline"
            value="reject"
            formNoValidate
            disabled={pending || reason.trim().length < 10}
          >
            Từ chối yêu cầu
          </Button>
        </div>
      )}
    </form>
  );
}

/** The group's supervisor (or Admin) gives the ticket to a technician of the group. */
export function TicketGroupAssignment({ ticket }: { ticket: ApiTicket }) {
  const { data: workspace } = useWorkspace(),
    write = useWrite(),
    actions = useActions();
  const [pending, setPending] = useState(false);
  const [assignee, setAssignee] = useState("");
  if (!workspace || isFinalTicketStatus(ticket.status) || ticket.status === "Đã giải quyết")
    return null;
  const user = workspace.user;
  const allowed =
    (user.role === "supervisor" && !!ticket.group_id && user.groupId === ticket.group_id) ||
    (user.role === "admin" && !!ticket.classified_by && !inTriage(ticket));
  if (!allowed) return null;
  const technicians = workspace.users
    .filter(
      (person) =>
        person.active &&
        person.role === "technician" &&
        (!ticket.group_id || person.group_id === ticket.group_id),
    )
    .sort((a, b) => (a.open_load || 0) - (b.open_load || 0));
  const chosen = technicians.find((person) => person.id === assignee);
  return (
    <form
      className="space-y-3 rounded-xl border p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!chosen) return;
        setPending(true);
        try {
          await write(`/tickets/${ticket.id}/assign`, {
            version: ticket.version,
            assigneeId: chosen.id,
          });
          setAssignee("");
          actions.notify("Đã chia việc", `${chosen.name} nhận xử lý ${ticket.id}.`);
        } catch {
          // useWrite already shows the error; keep the form open for a retry.
        } finally {
          setPending(false);
        }
      }}
    >
      <h3 className="font-bold">{ticket.assignee_id ? "Giao lại kỹ thuật viên" : "Chia việc"}</h3>
      <p className="text-sm text-muted-foreground">
        Nhóm {ticket.group_name || "—"} · Phân loại: {ticket.priority} · {ticket.category}. Danh
        sách xếp theo số Ticket đang mở, người rảnh nhất ở trên.
      </p>
      <Field label="Kỹ thuật viên">
        <select
          aria-label="Kỹ thuật viên"
          className="field"
          value={assignee}
          onChange={(event) => setAssignee(event.target.value)}
        >
          <option value="">
            {technicians.length ? "Chọn kỹ thuật viên" : "Nhóm chưa có kỹ thuật viên"}
          </option>
          {technicians
            .filter((person) => person.id !== ticket.assignee_id)
            .map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} · {person.open_load || 0} Ticket đang mở
              </option>
            ))}
        </select>
      </Field>
      <Button variant="brand" disabled={pending || !chosen}>
        {ticket.assignee_id ? "Giao lại" : "Giao việc"}
      </Button>
    </form>
  );
}
