'use client';

import { regionOptions } from "../../lib/regions";
import { useWorkbench } from "../../state/WorkbenchContext";

const HINT = "Filters the results already loaded in this browser. It does not rescan and needs no credentials.";

// Region filter for the active scan (decisions D-UI-6 and D-INV-1). Options: All regions, each
// scanned region (alphabetical), then Global and Unknown region. Each scan keeps its own choice.
// A native <select>, so Tab, arrow keys, Enter and Esc work as the browser provides.
// Hidden below the md breakpoint, as in the mockup.
export function RegionControl() {
  const { activeSession, regionFilter, setRegionFilter } = useWorkbench();
  if (!activeSession) return null;

  const options = regionOptions(activeSession);

  // GCP scans are project-wide: nothing to filter.
  if (options.length === 0) {
    return (
      <div className="wb-region">
        <select className="wb-select wb-select-region" aria-label="Region filter" title="GCP scans are not split by region." value="project" disabled onChange={() => undefined}>
          <option value="project">Project-wide</option>
        </select>
      </div>
    );
  }

  return (
    <div className="wb-region">
      <select
        className="wb-select wb-select-region"
        aria-label="Region filter"
        aria-describedby="wb-region-hint"
        title={HINT}
        value={options.some((item) => item.value === regionFilter) ? regionFilter : "all"}
        onChange={(event) => setRegionFilter(event.target.value)}
      >
        {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      <span id="wb-region-hint" className="wb-sr-only">{HINT}</span>
    </div>
  );
}
