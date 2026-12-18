'use client';

import { useState } from "react";
import { describeRegions } from "../../lib/regions";
import { PROVIDER_DOT, formatRelative, formatUtc } from "../../lib/sessions";
import { useNow } from "../../lib/useNow";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Badge, Panel } from "../ui/primitives";

// "Scans in this session", newest first. Removing a scan only forgets it in this tab's memory
// (after a confirmation step); nothing is deleted from any cloud account or from the backend.
export function SessionsTable() {
  const { sessions, activeSessionId, setActiveSessionId, removeSession } = useWorkbench();
  const now = useNow();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  return (
    <Panel>
      <div className="wb-panel-head">Scans in this session <small>{sessions.length}</small></div>
      <div className="wb-table-wrap">
        <table className="wb-table">
          <caption className="wb-sr-only">Scans completed in this browser tab, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">Account / project</th>
              <th scope="col">Regions</th>
              <th scope="col" className="wb-num">Resources</th>
              <th scope="col">Scanned</th>
              <th scope="col" className="wb-num">Checks</th>
              <th scope="col" className="wb-num">Findings</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const active = session.id === activeSessionId;
              const completed = session.scanStatus.filter((item) => item.status === "scanned").length;
              const total = session.scanStatus.length;
              const confirming = confirmId === session.id;
              return (
                <tr key={session.id} className={active ? "is-active" : undefined} aria-current={active ? "true" : undefined}>
                  <td>
                    <span className="wb-provider-cell">
                      <span className="wb-dot" style={{ background: PROVIDER_DOT[session.provider] }} aria-hidden="true" />
                      <span className="wb-mono">{session.provider}</span>
                    </span>
                  </td>
                  <td className="wb-mono">{session.accountId}</td>
                  <td className="wb-mono wb-regions-cell" title={describeRegions(session)}>{describeRegions(session)}</td>
                  <td className="wb-num wb-mono" title={session.provider === "GCP" ? "GCP scans return findings only, not a resource list." : undefined}>
                    {session.provider === "GCP" ? "-" : `${session.resources.length}${session.truncated ? "+" : ""}`}
                  </td>
                  <td className="wb-mono wb-muted" title={formatUtc(session.scannedAt)}>
                    {now === null ? formatUtc(session.scannedAt) : formatRelative(session.scannedAt, now)}
                  </td>
                  <td className="wb-num wb-mono">{total ? `${completed} / ${total}` : "-"}</td>
                  <td className="wb-num wb-mono">{session.findings.length}</td>
                  <td>
                    <div className="wb-actions">
                      {confirming ? (
                        <>
                          <span className="wb-note">Remove this scan from the session?</span>
                          <button type="button" className="wb-btn wb-btn-danger" onClick={() => { removeSession(session.id); setConfirmId(null); }}>
                            Confirm remove
                          </button>
                          <button type="button" className="wb-btn" autoFocus onClick={() => setConfirmId(null)}>Cancel</button>
                        </>
                      ) : (
                        <>
                          {active ? (
                            <Badge tone="cyan">Active</Badge>
                          ) : (
                            <button type="button" className="wb-btn" onClick={() => setActiveSessionId(session.id)}>Set active</button>
                          )}
                          <button type="button" className="wb-btn" onClick={() => setConfirmId(session.id)}
                            aria-label={`Remove scan of ${session.accountId} from this session`}>
                            Remove from session
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
