import {
  DataTable,
  PageHeader,
  PriorityBadge,
  SectionCard,
  StatusBadge,
  useActions,
  usePortalData,
  type Column,
} from "@/shared";
import type { QueueTicket } from "../data";

const columns: Column<QueueTicket>[] = [
  {
    key: "id",
    header: "Mã Ticket",
    cell: (ticket) => <span className="font-semibold text-primary">{ticket.id}</span>,
  },
  {
    key: "title",
    header: "Yêu cầu",
    cell: (ticket) => (
      <div className="min-w-40">
        <p className="font-semibold">{ticket.title}</p>
        <p className="text-xs text-muted-foreground">{ticket.category}</p>
      </div>
    ),
  },
  { key: "requester", header: "Người yêu cầu", cell: (ticket) => ticket.requester },
  { key: "assignee", header: "Người xử lý", cell: (ticket) => ticket.assignee },
  {
    key: "priority",
    header: "Ưu tiên",
    cell: (ticket) => <PriorityBadge priority={ticket.priority} />,
  },
  { key: "status", header: "Trạng thái", cell: (ticket) => <StatusBadge status={ticket.status} /> },
  { key: "comments", header: "Trao đổi", align: "center", cell: (ticket) => ticket.comment_count },
  { key: "updated", header: "Cập nhật lần cuối", cell: (ticket) => ticket.updatedAt },
];

export function HelpdeskTrackingPage() {
  const { queue } = usePortalData();
  const { openTicket } = useActions();
  const rows = [...queue].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));

  return (
    <div>
      <PageHeader
        eyebrow="Điều phối"
        title="Theo dõi công việc"
        description="Theo dõi tiến độ Ticket được giao và mở từng Ticket để xem chi tiết."
      />
      <SectionCard>
        <DataTable
          columns={columns}
          rows={rows}
          filters={[
            { label: "Trạng thái", value: (ticket) => ticket.status },
            { label: "Mức ưu tiên", value: (ticket) => ticket.priority },
            { label: "Loại yêu cầu", value: (ticket) => ticket.category },
            { label: "Phòng ban", value: (ticket) => ticket.department },
          ]}
          getRowKey={(ticket) => ticket.id}
          searchText={(ticket) =>
            `${ticket.id} ${ticket.title} ${ticket.requester} ${ticket.assignee}`
          }
          searchPlaceholder="Tìm mã, tiêu đề, người yêu cầu..."
          totalLabel="Ticket"
          onRowClick={(ticket) => openTicket(ticket.id)}
        />
      </SectionCard>
    </div>
  );
}
