import { useMemo } from "react";
import { matchesRegion } from "../lib/regions";
import { useWorkbench } from "./WorkbenchContext";

// The active scan's findings and checks, narrowed by the region filter. Filtering happens here, in
// the browser, on results that are already loaded.
export function useFilteredSession() {
  const { activeSession, regionFilter } = useWorkbench();
  return useMemo(() => {
    if (!activeSession) return { session: null, filter: regionFilter, findings: [], statuses: [] };
    return {
      session: activeSession,
      filter: regionFilter,
      findings: activeSession.findings.filter((item) => matchesRegion(regionFilter, item.region)),
      statuses: activeSession.scanStatus.filter((item) => matchesRegion(regionFilter, item.region)),
    };
  }, [activeSession, regionFilter]);
}
