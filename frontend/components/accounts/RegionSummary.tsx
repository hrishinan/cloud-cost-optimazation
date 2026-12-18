'use client';

import { money } from "../../lib/format";
import { matchesRegion, regionLabel, summarizeRegions } from "../../lib/regions";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Panel } from "../ui/primitives";

// "Resources by region" for the active AWS scan: counts from the scan, cost from Cost Explorer.
// It shows summaries only. The full resource list belongs to the Resources page (Phase D4).
// The header region filter narrows the rows; nothing here contacts the backend.
export function RegionSummary() {
  const { activeSession, regionFilter } = useWorkbench();
  if (!activeSession || activeSession.provider !== "AWS") return null;

  const rows = summarizeRegions(activeSession).filter((row) => matchesRegion(regionFilter, row.region));
  const currency = activeSession.cost?.currency ?? "USD";
  const hasCost = activeSession.cost !== null;
  const totals = rows.reduce(
    (sum, row) => ({ resources: sum.resources + row.resources, findings: sum.findings + row.findings, cost: sum.cost + (row.cost ?? 0) }),
    { resources: 0, findings: 0, cost: 0 },
  );

  return (
    <Panel>
      <div className="wb-panel-head">
        Resources by region
        <small>{regionFilter === "all" ? `${rows.length} rows` : regionLabel(regionFilter)}</small>
      </div>
      {rows.length === 0 ? (
        <div className="wb-panel-body wb-note">Nothing to show for this region.</div>
      ) : (
        <div className="wb-table-wrap wb-scroll">
          <table className="wb-table">
            <caption className="wb-sr-only">Resources, findings and cost per region for the active scan</caption>
            <thead>
              <tr>
                <th scope="col">Region</th>
                <th scope="col" className="wb-num">Resources</th>
                <th scope="col" className="wb-num">Findings</th>
                <th scope="col" className="wb-num">Cost (month to date)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.region}>
                  <td className="wb-mono">{regionLabel(row.region)}</td>
                  <td className="wb-num wb-mono">{row.resources}</td>
                  <td className="wb-num wb-mono">{row.findings}</td>
                  <td className="wb-num wb-mono">{hasCost && row.cost !== null ? money(row.cost, currency) : "-"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="wb-num wb-mono">{totals.resources}</td>
                <td className="wb-num wb-mono">{totals.findings}</td>
                <td className="wb-num wb-mono">{hasCost ? money(totals.cost, currency) : "-"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {activeSession.cost?.periodNote ? <div className="wb-panel-body wb-note">{activeSession.cost.periodNote}</div> : null}
    </Panel>
  );
}
