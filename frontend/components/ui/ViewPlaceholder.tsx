'use client';

import Link from "next/link";
import { useWorkbench } from "../../state/WorkbenchContext";
import type { NavItem } from "../shell/nav";
import { Badge, EmptyState, PageHeader, Panel, PlannedBadge } from "./primitives";

// Temporary content for every navigation target that is not built yet. It states the section's
// purpose and its current limitation and shows no data, demo figures or placeholder numbers.
// With no scan in the session it points to the Accounts page. It never redirects.
export function ViewPlaceholder({ item }: { item: NavItem }) {
  const { connected } = useWorkbench();

  const connectLink = <Link className="wb-link" href="/accounts">Connect an account</Link>;

  let title: string;
  let body: string;
  if (!connected && !item.planned) {
    title = "Connect an account";
    body = "This view shows data from a scan. Connect an AWS account or a GCP project on the Accounts & Scans page to run one.";
  } else if (item.planned) {
    title = "Planned: not available yet";
    body = item.limitation;
  } else {
    title = "Page not built yet";
    body = item.limitation;
  }

  return (
    <>
      <PageHeader
        title={item.label}
        description={item.summary}
        badges={item.planned ? <PlannedBadge /> : <Badge tone="blue" title="This page is built in a later phase">Page not built yet</Badge>}
      />
      <Panel>
        <EmptyState title={title} action={!connected ? connectLink : null}>
          {body}
        </EmptyState>
      </Panel>
    </>
  );
}
