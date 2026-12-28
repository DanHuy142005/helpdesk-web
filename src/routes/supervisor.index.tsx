import { createFileRoute } from "@tanstack/react-router";

import { SupervisorDashboardPage } from "@/portals/supervisor/pages/DashboardPage";
import { pageHead } from "@/shared";

export const Route = createFileRoute("/supervisor/")({
  head: () => pageHead("Dashboard · NexDesk Supervisor", "Tổng quan Ticket của nhóm chuyên môn."),
  component: SupervisorDashboardPage,
});
