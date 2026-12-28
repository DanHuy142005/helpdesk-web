import { Outlet, createFileRoute } from "@tanstack/react-router";

import { SupervisorLayout } from "@/portals/supervisor/SupervisorLayout";

export const Route = createFileRoute("/supervisor")({
  component: LayoutRoute,
});

function LayoutRoute() {
  return (
    <SupervisorLayout>
      <Outlet />
    </SupervisorLayout>
  );
}
