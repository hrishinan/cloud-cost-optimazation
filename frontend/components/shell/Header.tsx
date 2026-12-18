'use client';

import { READ_ONLY_WORDING } from "../../lib/copy";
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
        <div className="wb-brand">
          <div className="wb-brand-mark"><Icon name="cpu" size={14} /></div>
          <span className="wb-brand-name">CloudIntel <span>Workbench</span></span>
        </div>
        <div className="wb-badges">
          {/* Icon only below the xl breakpoint; the full wording is always in the DOM for screen readers. */}
          <Badge tone="amber" title={READ_ONLY_WORDING}>
            <Icon name="shield-check" size={12} />
            <span className="wb-badge-long">{READ_ONLY_WORDING}</span>
          </Badge>
        </div>
      </div>

      <div className="wb-header-center">
        <AccountSwitcher />
        <RegionControl />
        <div className="wb-search">
          <Icon name="search" size={14} />
          <input type="text" disabled placeholder="Search arrives with the data pages" aria-label="Search (not available yet)" />
        </div>
      </div>

      <div className="wb-header-right">
        <ScanTime />
        <ScanAlerts />
      </div>
    </header>
  );
}
