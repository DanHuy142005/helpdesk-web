import { isOpenTicketStatus, isOverdue, usePortalData, useActions } from "@/shared";
import { AlarmClock, CheckCircle2, Inbox, Plus, Ticket } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared";
import { DataTable, Field, KpiCard, PageHeader, PillTabs, SectionCard } from "@/shared";
import { ticketManagementColumns } from "../columns";

export function AdminTicketsPage() {
  const { tickets, stats, workspace } = usePortalData();
  const actions = useActions();
  const [tab, setTab] = useState("all");
  const [assignee, setAssignee] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const baseRows =
    tab === "all"
      ? tickets
      : tab === "unassigned"
        ? tickets.filter((t) => !t.assignee_id && isOpenTicketStatus(t.status))
        : tab === "helpdesk"
          ? tickets.filter((t) => t.queue_role === "helpdesk" && !t.assignee_id)
          : tab === "open"
            ? tickets.filter((t) => isOpenTicketStatus(t.status))
            : tab === "closed"
              ? tickets.filter((t) => t.status === "Đã đóng")
              : tickets.filter((t) => ["Đã giải quyết", "Đã đóng"].includes(t.status));
  const rows = baseRows.filter(
    (t) =>
      (!assignee || t.assignee_id === assignee) &&
      (!from || t.created_at.slice(0, 10) >= from) &&
      (!to || t.created_at.slice(0, 10) <= to),
  );

  return (
    <div>
      <PageHeader
        eyebrow="Vận hành"
        title="Quản lý Ticket"
        description="Phân công Ticket cho Helpdesk hoặc Technician, theo dõi tiến độ và hàng đợi chờ xử lý."
        actions={
          <Button variant="brand" onClick={() => actions.newTicket()}>
            <Plus /> Tạo Ticket
          </Button>
        }
      />
      <div className="mb-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Tổng Ticket" value={stats.total} icon={Ticket} />
        <KpiCard label="Đang mở" value={stats.active} trend="down" icon={Inbox} tone="info" />
        <KpiCard
          label="Quá hạn SLA"
          value={workspace.tickets.filter((t) => isOverdue(t, workspace.serverTime)).length}
          trend="down"
          icon={AlarmClock}
          tone="danger"
        />
        <KpiCard label="Đã giải quyết" value={stats.resolved} icon={CheckCircle2} tone="success" />
      </div>
      <SectionCard>
        <DataTable
          onRowClick={(t) => actions.openTicket(t.id)}
          columns={ticketManagementColumns}
          rows={rows}
          filterScope={`${tab}/${assignee}/${from}/${to}`}
          filters={[
            { label: "Trạng thái", value: (t) => t.status },
            { label: "Mức ưu tiên", value: (t) => t.priority },
            { label: "Loại yêu cầu", value: (t) => t.category },
            { label: "Phòng ban", value: (t) => t.department },
          ]}
          extraFilters={{
            count: [assignee, from, to].filter(Boolean).length,
            clear: () => {
              setAssignee("");
              setFrom("");
              setTo("");
            },
            control: (
              <>
                <div className="col-span-2">
                  <Field label="Người xử lý">
                    <select
                      className="field"
                      value={assignee}
                      onChange={(e) => setAssignee(e.target.value)}
                    >
                      <option value="">Tất cả</option>
                      {workspace.users
                        .filter((u) => ["helpdesk", "technician"].includes(u.role))
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>
                <Field label="Từ ngày">
                  <input
                    type="date"
                    className="field min-w-0"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </Field>
                <Field label="Đến ngày">
                  <input
                    type="date"
                    className="field min-w-0"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </Field>
              </>
            ),
          }}
          getRowKey={(t) => t.id}
          searchText={(t) => `${t.id} ${t.title} ${t.requester} ${t.category}`}
          searchPlaceholder="Tìm theo mã, tiêu đề, người yêu cầu..."
          totalLabel="bản ghi"
          toolbar={
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: "all", label: "Tất cả", count: tickets.length },
                { value: "unassigned", label: "Chờ phân công", count: stats.unassigned },
                { value: "helpdesk", label: "Chờ giao Helpdesk", count: stats.pendingHelpdesk },
                { value: "open", label: "Đang mở", count: stats.active },
                { value: "done", label: "Hoàn tất", count: stats.solved },
                { value: "closed", label: "Đã đóng", count: stats.closed },
              ]}
            />
          }
        />
      </SectionCard>
    </div>
  );
}
