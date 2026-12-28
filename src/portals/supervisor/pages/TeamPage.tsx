import { DataTable, PageHeader, SectionCard, UserAvatar, type Column } from "@/shared";
import { useGroupData, type GroupTechnician } from "../data";

const columns: Column<GroupTechnician>[] = [
  {
    key: "name",
    header: "Kỹ thuật viên",
    cell: (u) => (
      <div className="flex items-center gap-2">
        <UserAvatar name={u.name} />
        <div className="leading-tight">
          <p className="font-medium">{u.name}</p>
          <p className="text-xs text-muted-foreground">{u.position}</p>
        </div>
      </div>
    ),
  },
  { key: "open", header: "Đang mở", cell: (u) => u.open },
  {
    key: "overdue",
    header: "Quá hạn",
    cell: (u) => <span className={u.overdue ? "font-bold text-danger" : ""}>{u.overdue}</span>,
  },
  { key: "solved", header: "Đã giải quyết", cell: (u) => u.solved },
  {
    key: "active",
    header: "Tài khoản",
    cell: (u) => (u.active ? "Hoạt động" : "Tạm khóa"),
  },
];

export function SupervisorTeamPage() {
  const { group, technicians } = useGroupData();
  return (
    <div>
      <PageHeader
        eyebrow="Nhóm của tôi"
        title={group ? `Kỹ thuật viên nhóm ${group.name}` : "Kỹ thuật viên"}
        description="Số Ticket đang mở của từng người giúp chọn người rảnh khi chia việc. Admin thêm hoặc chuyển nhóm cho kỹ thuật viên ở trang Nhân viên."
      />
      <SectionCard>
        <DataTable
          columns={columns}
          rows={technicians}
          getRowKey={(u) => u.id}
          searchText={(u) => `${u.name} ${u.code}`}
          searchPlaceholder="Tìm kỹ thuật viên..."
        />
      </SectionCard>
    </div>
  );
}
