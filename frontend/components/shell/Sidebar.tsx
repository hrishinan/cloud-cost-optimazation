'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";
import { READ_ONLY_WORDING } from "../../lib/copy";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Icon } from "../icons";
import { NAV_GROUPS, NAV_ITEMS } from "./nav";

export function Sidebar({ open }: { open: boolean }) {
  const pathname = usePathname();
  const { activeSession } = useWorkbench();

  // Real values only: the checks the backend reported for the active scan.
  const statuses = activeSession?.scanStatus ?? [];
  const completed = statuses.filter((item) => item.status === "scanned").length;
  const total = statuses.length;
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const findingCount = activeSession?.findings.length;

  return (
    <aside id="wb-sidebar" className={`wb-sidebar${open ? " is-open" : ""}`} aria-label="Sidebar">
      <div className="wb-nav-scroll">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="wb-nav-group">
            <div className="wb-nav-title">{group.label}</div>
            <nav className="wb-nav" aria-label={group.label}>
              {NAV_ITEMS.filter((item) => item.group === group.id).map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={`wb-nav-item${active ? " is-active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon name={item.icon} />
                    <span className="wb-nav-label">{item.label}</span>
                    {item.planned ? (
                      <span className="wb-nav-tag" title="Planned: no backend capability yet">Planned</span>
                    ) : item.id === "opportunities" && findingCount !== undefined ? (
                      <span className="wb-nav-count" title="Findings from the active scan">{findingCount}</span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      <div className="wb-sidebar-foot">
        <div className="wb-foot-row">
          <span>Scan checks completed</span>
          <b>{total ? `${completed} / ${total}` : "none yet"}</b>
        </div>
        <div className="wb-progress" role="progressbar" aria-label="Scan checks completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div style={{ width: `${pct}%` }} />
        </div>
        <div className="wb-foot-note">
          <Icon name="lock" size={12} />
          <span>{READ_ONLY_WORDING}</span>
        </div>
      </div>
    </aside>
  );
}
