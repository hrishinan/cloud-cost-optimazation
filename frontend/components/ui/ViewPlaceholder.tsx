import Link from "next/link";
import type { NavItem } from "../shell/nav";
import { Badge, Notice, PageHeader, Panel, PlannedBadge } from "./primitives";

// Temporary content for every navigation target while the individual pages are still being built.
// It states the section's purpose and its current limitation; it contains no data.
export function ViewPlaceholder({ item }: { item: NavItem }) {
  return (
    <>
      <PageHeader
        title={item.label}
        description={item.summary}
        badges={item.planned ? <PlannedBadge /> : <Badge tone="blue" title="Shell preview">Page not built yet</Badge>}
      />
      <Notice title={item.planned ? "Planned: current limitation" : "Shell preview"} icon={item.planned ? "alert-triangle" : "info"}>
        {item.limitation}
      </Notice>
      <Panel padded>
        <dl className="wb-kv">
          <dt>Status</dt>
          <dd>{item.planned ? "Planned (no backend capability yet)" : "Page pending (backend data exists)"}</dd>
          <dt>Data shown</dt>
          <dd>None. No demo or placeholder figures are displayed.</dd>
          <dt>Current analysis</dt>
          <dd>
            The existing connect and analysis page is still available at <Link className="wb-link" href="/">/</Link>.
          </dd>
        </dl>
      </Panel>
    </>
  );
}
