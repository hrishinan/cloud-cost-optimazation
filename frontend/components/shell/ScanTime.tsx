'use client';

import { useWorkbench } from "../../state/WorkbenchContext";
import { formatAgo, formatUtc } from "../../lib/sessions";
import { useNow } from "../../lib/useNow";

// "Scan: 12m ago (UTC)" for the active scan. Hidden when there is no session.
// The clock starts after mount so server and client HTML agree.
export function ScanTime() {
  const { activeSession } = useWorkbench();
  const now = useNow();

  if (!activeSession) return null;

  return (
    <div className="wb-lastscan" title={`Scan finished ${formatUtc(activeSession.scannedAt)} (time taken in this browser)`}>
      <span className="wb-dot" style={{ width: 6, height: 6, background: "var(--wb-green)" }} aria-hidden="true" />
      <span>Scan:</span>
      <b>{now === null ? formatUtc(activeSession.scannedAt) : formatAgo(activeSession.scannedAt, now)}</b>
    </div>
  );
}
