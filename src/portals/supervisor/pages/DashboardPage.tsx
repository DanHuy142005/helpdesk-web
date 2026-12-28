import { Link } from "@tanstack/react-router";
import { AlarmClock, ArrowRight, ClipboardList, ListTodo, UsersRound } from "lucide-react";

import {
  Button,
  DataTable,
  KpiCard,
  OverviewHero,
  ProgressBar,
  SectionCard,
  useActions,
} from "@/shared";
import { useGroupData } from "../data";
import { groupTicketColumns } from "./columns";

export function SupervisorDashboardPage() {
  const { group, open, toAssign, inProgress, overdue, technicians } = useGroupData();
  const actions = useActions();
  const urgent = [...overdue, ...toAssign.filter((t) => !overdue.includes(t))].slice(0, 6);
  return (
    <div className="space-y-5">
      <OverviewHero
        title={group ? `Nhóm ${group.name}` : "Bạn chưa thuộc nhóm nào"}
        subtitle={
          group
            ? "Helpdesk gán Ticket cho nhóm; bạn chia việc cho kỹ thuật viên phù hợp."
            : "Liên hệ Admin để được gán làm trưởng nhóm."
        }
        actions={
          <Button variant="brand" size="sm" asChild>
            <Link to="/supervisor/queue">
              Chia việc <ArrowRight />
            </Link>
          </Button>
        }
        stats={[
          { value: String(toAssign.length), label: "Chờ chia việc" },
          { value: String(inProgress.length), label: "Đang xử lý" },
          { value: String(overdue.length), label: "Quá hạn SLA" },
          { value: String(technicians.length), label: "Kỹ thuật viên" },
        ]}
      />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Chờ chia việc" value={toAssign.length} icon={ListTodo} tone="warning" />
        <KpiCard label="Đang mở" value={open.length} icon={ClipboardList} tone="info" />
        <KpiCard label="Quá hạn SLA" value={overdue.length} icon={AlarmClock} tone="danger" />
        <KpiCard label="Kỹ thuật viên" value={technicians.length} icon={UsersRound} />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard
          title="Cần xử lý ngay"
          description="Ticket quá hạn và Ticket chưa giao. Nhấn để mở và giao việc."
          className="xl:col-span-8"
        >
          <DataTable
            onRowClick={(t) => actions.openTicket(t.id)}
            columns={groupTicketColumns}
            rows={urgent}
            getRowKey={(t) => t.id}
            searchText={(t) => `${t.id} ${t.title}`}
          />
        </SectionCard>
        <SectionCard title="Tải công việc" className="xl:col-span-4">
          <ul className="space-y-4">
            {technicians.map((person) => (
              <li key={person.id}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-semibold">{person.name}</span>
                  <span className="text-muted-foreground">{person.open} đang mở</span>
                </div>
                <ProgressBar
                  value={Math.min(100, person.open * 20)}
                  tone={person.overdue ? "danger" : person.open > 3 ? "warning" : "primary"}
                />
              </li>
            ))}
            {!technicians.length && (
              <li className="text-sm text-muted-foreground">Nhóm chưa có kỹ thuật viên.</li>
            )}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
