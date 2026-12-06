import { createFileRoute, Outlet } from "@tanstack/react-router";
import { CockpitShell } from "@/components/layout/cockpit-shell";
import { SetupChecklist } from "@/components/layout/setup-checklist";
import { AgencyBootstrap } from "@/components/layout/agency-bootstrap";
import { AgencyGate } from "@/lib/auth-guards";
import { privatePageHead } from "@/lib/seo";

export const Route = createFileRoute("/app")({
  head: () => privatePageHead("Cockpit"),
  component: AgencyAppLayout,
});

function AgencyAppLayout() {
  return (
    <AgencyGate>
      <AgencyBootstrap>
        <CockpitShell>
          <SetupChecklist />
          <Outlet />
        </CockpitShell>
      </AgencyBootstrap>
    </AgencyGate>
  );
}
