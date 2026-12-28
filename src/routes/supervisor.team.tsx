import { createFileRoute } from "@tanstack/react-router";

import { SupervisorTeamPage } from "@/portals/supervisor/pages/TeamPage";
import { pageHead } from "@/shared";

export const Route = createFileRoute("/supervisor/team")({
  head: () =>
    pageHead("Kỹ thuật viên · NexDesk Supervisor", "Tải công việc của kỹ thuật viên trong nhóm."),
  component: SupervisorTeamPage,
});
