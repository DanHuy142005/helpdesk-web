import { LayoutDashboard, ListTodo, UsersRound, UserRoundCog } from "lucide-react";

import type { PortalConfig } from "@/shared";

export const supervisorConfig: PortalConfig = {
  id: "supervisor",
  themeClass: "portal-supervisor",
  homeTo: "/supervisor",
  brand: { name: "NexDesk", product: "Supervisor Portal", icon: UserRoundCog },
  user: { name: "Trưởng nhóm", role: "Supervisor", initials: "TN" },
  greeting: { title: "Xin chào", subtitle: "Ticket của nhóm" },
  searchPlaceholder: "Tìm Ticket của nhóm...",
  nav: [
    {
      title: "Nhóm của tôi",
      items: [
        { label: "Dashboard", to: "/supervisor", icon: LayoutDashboard, exact: true },
        { label: "Chia việc", to: "/supervisor/queue", icon: ListTodo },
        { label: "Kỹ thuật viên", to: "/supervisor/team", icon: UsersRound },
      ],
    },
  ],
  promo: {
    title: "Quá hạn SLA",
    text: "Ticket quá hạn báo trưởng nhóm trước; quá thêm 4 giờ sẽ báo Admin.",
    cta: "Xem Ticket nhóm",
    to: "/supervisor/queue",
  },
};
