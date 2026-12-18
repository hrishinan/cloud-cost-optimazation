import Link from "next/link";
import type { NavItem } from "../shell/nav";
import { Badge, EmptyState, PageHeader, Panel, PlannedBadge } from "./primitives";

// Temporary content for every navigation target until its page is built. It states the section's
// purpose and its current limitation and shows no data, demo figures or placeholder numbers.
export function ViewPlaceholder({ item }: { item: NavItem }) {
  return (
    <>
      <PageHeader
        title={item.label}
        description={item.summary}
        badges={item.planned ? <PlannedBadge /> : <Badge tone="blue" title="This page is built in a later phase">Page not built yet</Badge>}
      />
      <Panel>
        <EmptyState
          title={item.planned ? "Planned: not available yet" : "Page not built yet"}
          action={
            item.planned ? null : (
              <Link className="wb-link" href="/">Open the current analysis</Link>
            )
          }
        >
          {item.limitation}
        </EmptyState>
      </Panel>
    </>
  );
}
