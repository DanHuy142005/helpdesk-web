import { AlarmClock } from "lucide-react";

import { PriorityBadge, StatusBadge, type Column } from "@/shared";
import type { GroupTicket } from "../data";

export const groupTicketColumns: Column<GroupTicket>[] = [
  {
    key: "id",
    header: "Mã",
    cell: (t) => <span className="font-semibold text-primary">{t.id}</span>,
  },
  {
    key: "title",
    header: "Sự cố",
    cell: (t) => (
      <div className="max-w-[260px]">
        <p className="truncate font-semibold">{t.title}</p>
        <p className="text-xs text-muted-foreground">
          {t.requester} · {t.category}
        </p>
      </div>
    ),
  },
  { key: "priority", header: "Ưu tiên", cell: (t) => <PriorityBadge priority={t.priority} /> },
  {
    key: "assignee",
    header: "Kỹ thuật viên",
    cell: (t) => (
      <span className={t.assignee_id ? "" : "font-semibold text-warning"}>
        {t.assignee_id ? t.assignee : "Chưa giao"}
      </span>
    ),
  },
  {
    key: "sla",
    header: "SLA",
    cell: (t) => (
      <span
        className={
          t.slaRisk
            ? "inline-flex items-center gap-1 font-bold text-danger"
            : "text-muted-foreground"
        }
      >
        {t.slaRisk && <AlarmClock className="size-3.5" />} {t.slaLeft}
      </span>
    ),
  },
  { key: "status", header: "Trạng thái", cell: (t) => <StatusBadge status={t.status} /> },
];
