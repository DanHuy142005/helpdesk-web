import { useState } from "react";

import { DataTable, PageHeader, PillTabs, SectionCard, useActions } from "@/shared";
import { useGroupData } from "../data";
import { groupTicketColumns } from "./columns";

export function SupervisorQueuePage() {
  const { tickets, toAssign, inProgress, overdue } = useGroupData();
  const actions = useActions();
  const [tab, setTab] = useState("assign");
  const rows =
    tab === "assign"
      ? toAssign
      : tab === "progress"
        ? inProgress
        : tab === "overdue"
          ? overdue
          : tickets;
  return (
    <div>
      <PageHeader
        eyebrow="Nhóm của tôi"
        title="Chia việc"
        description="Mở Ticket để giao cho một kỹ thuật viên trong nhóm, giao lại khi cần, hoặc trả về Helpdesk nếu Ticket sai nhóm."
      />
      <SectionCard>
        <DataTable
          onRowClick={(t) => actions.openTicket(t.id)}
          columns={groupTicketColumns}
          rows={rows}
          filterScope={tab}
          filters={[
            { label: "Trạng thái", value: (t) => t.status },
            { label: "Mức ưu tiên", value: (t) => t.priority },
            { label: "Loại yêu cầu", value: (t) => t.category },
          ]}
          getRowKey={(t) => t.id}
          searchText={(t) => `${t.id} ${t.title} ${t.requester} ${t.assignee}`}
          searchPlaceholder="Tìm Ticket của nhóm..."
          toolbar={
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: "assign", label: "Chờ chia việc", count: toAssign.length },
                { value: "progress", label: "Đang xử lý", count: inProgress.length },
                { value: "overdue", label: "Quá hạn SLA", count: overdue.length },
                { value: "all", label: "Tất cả", count: tickets.length },
              ]}
            />
          }
        />
      </SectionCard>
    </div>
  );
}
