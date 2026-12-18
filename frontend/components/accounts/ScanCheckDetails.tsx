'use client';

import { SCAN_CHECKS_ID } from "../../lib/ids";
import { regionLabel } from "../../lib/regions";
import { useWorkbench } from "../../state/WorkbenchContext";
import { useFilteredSession } from "../../state/useFilteredSession";
import { Badge, EmptyState, Panel } from "../ui/primitives";

// Restates the status words the backend (or this app, for failed requests) reported. It does not
// guess causes: the error code, reason and message columns are the backend's own text.
const EXPLANATIONS: Record<string, string> = {
  access_denied: "AWS denied access for this check. The error code is shown.",
  not_enabled: "AWS reported the region or service as not enabled for this account.",
  timeout: "This part did not finish before the scan's time limit.",
  skipped: "This part was not scanned.",
  error: "AWS returned an error for this check. The error code is shown.",
  permission_missing_or_unavailable:
    "The backend reported this check as permission missing or unavailable. The message, if any, is the error code it returned.",
  request_failed: "The request for this part of the scan did not succeed. The message is the backend's response.",
};

function explain(status: string): string {
  return EXPLANATIONS[status] ?? `The backend reported the status "${status.replaceAll("_", " ")}".`;
}

// Checks of the active scan, narrowed by the header region filter.
export function ScanCheckDetails() {
  const { session, statuses, filter } = useFilteredSession();
  const { problemsOnlyChoice, setProblemsOnly } = useWorkbench();
  if (!session) return null;

  const heading = [session.provider, session.accountId].join(" · ");
  // A problem is any status other than "scanned". Without a choice from the user, the table shows
  // problems only whenever there is at least one.
  const problems = statuses.filter((item) => item.status !== "scanned");
  const problemsOnly = problemsOnlyChoice ?? problems.length > 0;
  const rows = problemsOnly ? problems : statuses;

  return (
    <Panel id={SCAN_CHECKS_ID} label="Scan check details">
      <div className="wb-panel-head">
        Scan check details
        <small>{heading}{filter !== "all" ? ` · ${regionLabel(filter)}` : ""}</small>
        {statuses.length ? (
          <>
            <small aria-live="polite">{`${problems.length} ${problems.length === 1 ? "problem" : "problems"} · ${statuses.length} checks`}</small>
            <label className="wb-choice wb-head-action">
              <input type="checkbox" checked={problemsOnly} onChange={(event) => setProblemsOnly(event.target.checked)} />
              <span>Show problems only</span>
            </label>
          </>
        ) : null}
      </div>
      {statuses.length === 0 ? (
        <EmptyState>{filter === "all" ? "The backend returned no check results for this scan." : "No checks were reported for this region."}</EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState>No problems in these checks.</EmptyState>
      ) : (
        <div className="wb-table-wrap wb-scroll">
          <table className="wb-table">
            <caption className="wb-sr-only">Checks reported for the active scan, per region and service</caption>
            <thead>
              <tr>
                <th scope="col">Region</th>
                <th scope="col">Check</th>
                <th scope="col">Status</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item, index) => {
                const ok = item.status === "scanned";
                return (
                  <tr key={`${item.region ?? "project"}-${item.service}-${index}`}>
                    <td className="wb-mono">{item.region ? regionLabel(item.region) : "Project-wide"}</td>
                    <td>{item.service}</td>
                    <td><Badge tone={ok ? "green" : "amber"}>{item.status.replaceAll("_", " ")}</Badge></td>
                    <td className="wb-check-detail">
                      {ok ? (
                        item.zones !== null ? <span className="wb-mono">Zones with running VMs: {item.zones}</span> : <span className="wb-muted">Completed.</span>
                      ) : (
                        <>
                          <span>{explain(item.status)}</span>
                          {item.errorCode ? <span className="wb-mono wb-muted">Error code: {item.errorCode}</span> : null}
                          {item.reason ? <span className="wb-mono wb-muted">Reason: {item.reason}</span> : null}
                          {item.message ? <span className="wb-mono wb-muted">Message: {item.message}</span> : null}
                          {!item.errorCode && !item.reason && !item.message ? <span className="wb-mono wb-muted">No further details returned.</span> : null}
                        </>
                      )}
                      {ok && item.reason ? <span className="wb-mono wb-muted">Reason: {item.reason}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
