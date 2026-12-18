'use client';

import { READ_ONLY_WORDING } from "../../../lib/copy";
import { useWorkbench } from "../../../state/WorkbenchContext";
import { AccountNotices } from "../../../components/accounts/AccountNotices";
import { ConnectPanel } from "../../../components/accounts/ConnectPanel";
import { IntroPanel } from "../../../components/accounts/IntroPanel";
import { RegionSummary } from "../../../components/accounts/RegionSummary";
import { ScanCheckDetails } from "../../../components/accounts/ScanCheckDetails";
import { SessionsTable } from "../../../components/accounts/SessionsTable";
import { Icon } from "../../../components/icons";
import { Badge, PageHeader } from "../../../components/ui/primitives";

// Accounts & Scans (mockup lines 2630-2750). Real data only: this tab's scans, a per-region summary
// and the checks the backend reported. Summaries only: the full resource list is the Resources page. There is no permission audit, scan history over time or resource count because
// the backend provides none of them.
export default function AccountsPage() {
  const { sessions } = useWorkbench();
  return (
    <>
      <PageHeader
        title="Accounts & Scans"
        description="Connect an account, review the scans from this session and the checks that completed or failed."
        badges={
          <Badge tone="amber" title={READ_ONLY_WORDING}>
            <Icon name="shield-check" size={12} />
            {READ_ONLY_WORDING}
          </Badge>
        }
      />
      {sessions.length === 0 ? <IntroPanel /> : null}
      <ConnectPanel />
      {sessions.length > 0 ? (
        <>
          <AccountNotices />
          <SessionsTable />
          <RegionSummary />
          <ScanCheckDetails />
        </>
      ) : null}
    </>
  );
}
