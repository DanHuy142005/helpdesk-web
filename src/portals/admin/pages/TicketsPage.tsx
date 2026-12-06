import { isOpenTicketStatus, isOverdue, usePortalData, useActions } from "@/shared";
import { AlarmClock, CheckCircle2, Filter, Inbox, Plus, Ticket } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared";
import { DataTable, KpiCard, PageHeader, PillTabs, SectionCard } from "@/shared";
import { ticketColumns } from "../columns";

export function AdminTicketsPage() {
  const { tickets, stats, workspace } = usePortalData();
  const actions = useActions();
  const [tab, setTab] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [priority, setPriority] = useState(""),
    [assignee, setAssignee] = useState(""),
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
      (!priority || t.priority === priority) &&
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
          <>
            <Button variant="outline" onClick={() => setFiltersOpen((v) => !v)}>
              <Filter /> Bộ lọc
            </Button>
            <Button variant="brand" onClick={() => actions.newTicket()}>
              <Plus /> Tạo Ticket
            </Button>
          </>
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
        {filtersOpen && (
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <select
              aria-label="Lọc ưu tiên"
              className="field"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="">Mọi mức ưu tiên</option>
              {["Khẩn cấp", "Cao", "Trung bình", "Thấp"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select
              aria-label="Lọc người xử lý"
              className="field"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Mọi người xử lý</option>
              {workspace.users
                .filter((u) => ["helpdesk", "technician"].includes(u.role))
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
            <input
              aria-label="Từ ngày"
              type="date"
              className="field"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <input
              aria-label="Đến ngày"
              type="date"
              className="field"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        )}
        <DataTable
          onRowClick={(t) => actions.openTicket(t.id)}
          columns={ticketColumns}
          rows={rows}
          filterScope={tab}
          filters={[
            { label: "Trạng thái", value: (t) => t.status },
            { label: "Mức ưu tiên", value: (t) => t.priority },
            { label: "Loại yêu cầu", value: (t) => t.category },
            { label: "Phòng ban", value: (t) => t.department },
          ]}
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
