'use client';

import Link from "next/link";
import { READ_ONLY_SHORT, READ_ONLY_WORDING } from "../../lib/copy";
import { Icon } from "../icons";
import { Badge } from "../ui/primitives";
import { AccountSwitcher } from "./AccountSwitcher";
import { RegionControl } from "./RegionControl";
import { ScanAlerts } from "./ScanAlerts";
import { ScanTime } from "./ScanTime";

// Layout follows the mockup header (docs/design/cloud_intelligence_workbench.html, lines 135-232):
// left: menu button, brand, badge. centre: account, region, search. right: scan time, alerts.
export function Header({ navOpen, onToggleNav }: { navOpen: boolean; onToggleNav: () => void }) {
  return (
    <header className="wb-header">
      <div className="wb-header-left">
        <button
          type="button"
          className="wb-menu-btn"
          aria-label="Toggle navigation menu"
          aria-expanded={navOpen}
          aria-controls="wb-sidebar"
          onClick={onToggleNav}
        >
          <Icon name="menu" />
        </button>
        <Link href="/" className="wb-brand" aria-label="CloudIntel Workbench home">
          <div className="wb-brand-mark"><Icon name="cpu" size={14} /></div>
          <span className="wb-brand-name">CloudIntel <span>Workbench</span></span>
        </Link>
        <div className="wb-badges">
          {/* The short text shows from the xl breakpoint up and never truncates; below that only the
              icon shows. The full sentence is the accessible name and the tooltip at every width. */}
          <Badge tone="amber" title={READ_ONLY_WORDING} ariaLabel={READ_ONLY_WORDING} role="note">
            <Icon name="shield-check" size={12} />
            <span className="wb-badge-short" aria-hidden="true">{READ_ONLY_SHORT}</span>
          </Badge>
        </div>
      </div>

      <div className="wb-header-center">
        <AccountSwitcher />
        <RegionControl />
        {/* Planned: global search (jump to a resource ID, service or tag, as in the mockup). It is
            left out until search exists, rather than showing a disabled box. */}
      </div>

      <div className="wb-header-right">
        <ScanTime />
        <ScanAlerts />
      </div>
    </header>
  );
}
