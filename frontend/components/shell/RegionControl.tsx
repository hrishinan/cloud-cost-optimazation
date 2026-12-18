'use client';

import { useWorkbench } from "../../state/WorkbenchContext";

const ALL_REGIONS_HINT = "All regions is not available yet: multi-region scans are planned.";

// Shows the region of the active scan (decision D-UI-6). "All regions" is listed but disabled.
// The control does not filter data or start a scan. Hidden below the md breakpoint, as in the mockup.
export function RegionControl() {
  const { activeSession } = useWorkbench();
  if (!activeSession) return null;

  return (
    <div className="wb-region">
      <select
        className="wb-select wb-select-region"
        aria-label="Region"
        aria-describedby="wb-region-hint"
        title={`Region of the active scan. ${ALL_REGIONS_HINT}`}
        value="active"
        onChange={() => undefined}
      >
        <option value="active">{activeSession.region ?? "Project-wide"}</option>
        <option value="all" disabled>All regions (planned)</option>
      </select>
      <span id="wb-region-hint" className="wb-sr-only">{ALL_REGIONS_HINT}</span>
    </div>
  );
}
