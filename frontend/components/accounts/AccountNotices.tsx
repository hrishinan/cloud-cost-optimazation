'use client';

import { useWorkbench } from "../../state/WorkbenchContext";
import { Notice } from "../ui/primitives";

// Notices about the active scan as a whole. They ignore the region filter.
export function AccountNotices() {
  const { activeSession } = useWorkbench();
  if (!activeSession) return null;

  const discoveryFailed = activeSession.scanStatus.some((item) => item.service === "Region discovery" && item.status !== "scanned");
  if (!discoveryFailed && !activeSession.truncated) return null;

  // With "all regions" nothing regional could be scanned. With a list, the regions were tried as given.
  const discoveryText = activeSession.regionsRequested === "all"
    ? "Could not list enabled regions. Only global resources and cost were scanned."
    : "Could not list enabled regions. The selected regions were scanned as given; some may not be enabled.";
  return (
    <div className="wb-notices">
      {discoveryFailed ? (
        <Notice title="Region list unavailable" icon="alert-triangle">{discoveryText}</Notice>
      ) : null}
      {activeSession.truncated ? (
        <Notice title="Results limited" icon="alert-triangle">
          Results were limited to the first {activeSession.resources.length.toLocaleString("en-US")} resources.
        </Notice>
      ) : null}
    </div>
  );
}
