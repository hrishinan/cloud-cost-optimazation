'use client';

import Link from "next/link";
import { useWorkbench } from "../../state/WorkbenchContext";
import { PROVIDER_DOT, sessionOptionLabel } from "../../lib/sessions";
import { Icon } from "../icons";

// Lists the scans completed in this browser tab (decision D-UI-1). It is a native <select>, so
// Tab, Enter, arrow keys and Esc work as the browser provides. Switching only changes which
// stored scan the views show; it never contacts the backend.
export function AccountSwitcher() {
  const { sessions, activeSessionId, activeSession, setActiveSessionId } = useWorkbench();

  if (sessions.length === 0) {
    return (
      <>
        <span className="wb-conn wb-conn-empty" role="status">
          <span className="wb-dot" aria-hidden="true" />
          No accounts connected
        </span>
        <Link href="/accounts" className="wb-conn-action" aria-label="Connect an account">
          <Icon name="plus" size={14} />
          <span>Connect an account</span>
        </Link>
      </>
    );
  }

  return (
    <div className="wb-select-wrap">
      <span className="wb-dot wb-select-dot" style={{ background: activeSession ? PROVIDER_DOT[activeSession.provider] : undefined }} aria-hidden="true" />
      <select
        className="wb-select wb-select-account"
        aria-label="Active account scan"
        title="Scan results are kept in this browser tab only. Rescanning needs the credentials again."
        value={activeSessionId ?? ""}
        onChange={(event) => setActiveSessionId(event.target.value)}
      >
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>{sessionOptionLabel(session, sessions)}</option>
        ))}
      </select>
    </div>
  );
}
