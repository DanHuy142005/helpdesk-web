import { isOpenTicketStatus, isOverdue, usePortalData } from "@/shared";

/** The supervisor's group: its tickets split by stage, and its technicians' load. */
export function useGroupData() {
  const data = usePortalData();
  const { tickets, workspace } = data;
  const group = workspace.groups.find((g) => g.id === workspace.user.groupId) || null;
  const open = tickets.filter((t) => isOpenTicketStatus(t.status));
  const toAssign = open.filter((t) => !t.assignee_id);
  const inProgress = open.filter((t) => !!t.assignee_id);
  const overdue = open.filter((t) => isOverdue(t, workspace.serverTime));
  const technicians = workspace.users
    .filter((u) => u.role === "technician" && u.group_id === workspace.user.groupId)
    .map((u) => ({
      ...u,
      open: open.filter((t) => t.assignee_id === u.id).length,
      overdue: overdue.filter((t) => t.assignee_id === u.id).length,
      solved: tickets.filter(
        (t) => t.assignee_id === u.id && ["Đã giải quyết", "Đã đóng"].includes(t.status),
      ).length,
    }))
    .sort((a, b) => a.open - b.open);
  return { ...data, group, open, toAssign, inProgress, overdue, technicians };
}
export type GroupTicket = ReturnType<typeof usePortalData>["tickets"][number];
export type GroupTechnician = ReturnType<typeof useGroupData>["technicians"][number];
