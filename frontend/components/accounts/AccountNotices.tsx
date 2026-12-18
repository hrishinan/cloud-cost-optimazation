'use client';

import { useWorkbench } from "../../state/WorkbenchContext";
import { Notice } from "../ui/primitives";

// Notices about the active scan as a whole. They ignore the region filter.
export function AccountNotices() {
  const { activeSession } = useWorkbench();
  if (!activeSession) return null;

  const discoveryFailed = activeSession.scanStatus.some((item) => item.service === "Region discovery" && item.status !== "scanned");
  if (!discoveryFailed && !activeSession.truncated) return null;

  return (
    <div className="wb-notices">
      {discoveryFailed ? (
        <Notice title="Region list unavailable" icon="alert-triangle">
          Could not list enabled regions. Only global resources and cost were scanned.
        </Notice>
      ) : null}
      {activeSession.truncated ? (
        <Notice title="Results limited" icon="alert-triangle">
          Results were limited to the first {activeSession.resources.length.toLocaleString("en-US")} resources.
        </Notice>
      ) : null}
    </div>
  );
}
