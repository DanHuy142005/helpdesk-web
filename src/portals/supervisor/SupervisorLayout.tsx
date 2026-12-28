import type { ReactNode } from "react";

import { PortalShell } from "@/shared";
import { supervisorConfig } from "./config";

export function SupervisorLayout({ children }: { children: ReactNode }) {
  return <PortalShell config={supervisorConfig}>{children}</PortalShell>;
}
