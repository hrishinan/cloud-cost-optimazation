'use client';

import { useWorkbench } from "../../state/WorkbenchContext";
import { Badge, EmptyState, Panel } from "../ui/primitives";

// Restates the status words the backend (or this app, for failed requests) reported. It does not
// guess causes: the message column is the backend's own text.
const EXPLANATIONS: Record<string, string> = {
  permission_missing_or_unavailable:
    "The backend reported this check as permission missing or unavailable. The message, if any, is the error code it returned.",
  request_failed: "The request for this part of the scan did not succeed. The message is the backend's response.",
};

function explain(status: string): string {
  return EXPLANATIONS[status] ?? `The backend reported the status "${status.replaceAll("_", " ")}".`;
}

export function ScanCheckDetails() {
  const { activeSession } = useWorkbench();
  if (!activeSession) return null;

  const { provider, accountId, region, scanStatus } = activeSession;
  const heading = [provider, accountId, region].filter(Boolean).join(" · ");

  return (
    <Panel>
      <div className="wb-panel-head">Scan check details <small>{heading}</small></div>
      {scanStatus.length === 0 ? (
        <EmptyState>The backend returned no check results for this scan.</EmptyState>
      ) : (
        <div className="wb-table-wrap">
          <table className="wb-table">
            <caption className="wb-sr-only">Checks reported for the active scan</caption>
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Status</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {scanStatus.map((item, index) => {
                const scanned = item.status === "scanned";
                return (
                  <tr key={`${item.service}-${index}`}>
                    <td>{item.service}</td>
                    <td>
                      <Badge tone={scanned ? "green" : "amber"}>{item.status.replaceAll("_", " ")}</Badge>
                    </td>
                    <td className="wb-check-detail">
                      {scanned ? (
                        item.zones !== undefined ? <span className="wb-mono">Zones with running VMs: {item.zones}</span> : <span className="wb-muted">Completed.</span>
                      ) : (
                        <>
                          <span>{explain(item.status)}</span>
                          <span className="wb-mono wb-muted">{item.message ? `Message: ${item.message}` : "No message returned."}</span>
                        </>
                      )}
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
