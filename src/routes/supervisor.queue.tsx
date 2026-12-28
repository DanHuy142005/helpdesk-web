import { createFileRoute } from "@tanstack/react-router";

import { SupervisorQueuePage } from "@/portals/supervisor/pages/QueuePage";
import { pageHead } from "@/shared";

export const Route = createFileRoute("/supervisor/queue")({
  head: () => pageHead("Chia việc · NexDesk Supervisor", "Giao Ticket của nhóm cho kỹ thuật viên."),
  component: SupervisorQueuePage,
});
