'use client';

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Icon } from "../icons";
import { Badge } from "../ui/primitives";

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function Header({ navOpen, onToggleNav }: { navOpen: boolean; onToggleNav: () => void }) {
  const { connected, connectedLabel, provider, lastAnalysis, notices } = useWorkbench();
  const [noticesOpen, setNoticesOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close the notices menu on outside click or Escape.
  useEffect(() => {
    if (!noticesOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setNoticesOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setNoticesOpen(false); };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [noticesOpen]);

  const dotColor = !connected ? undefined : provider === "AWS" ? "var(--wb-amber)" : provider === "GCP" ? "var(--wb-blue)" : undefined;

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
          <span className="wb-brand-name">Cloud Intelligence <span>Workbench</span></span>
        </div>
        <div className="wb-badges">
          <span title="The application only issues read-only cloud API calls (describe, get, list, query). It never changes cloud resources.">
            <Badge tone="green"><Icon name="shield-check" size={12} /> Read-only</Badge>
          </span>
          <span title="Results exist only in this browser tab. Nothing is stored, and credentials are not kept.">
            <Badge tone="cyan">Session only</Badge>
          </span>
        </div>
      </div>

      <div className="wb-header-center">
        <span className="wb-conn" title={connected ? "Connected account for this session" : "No account connected in this session"}>
          <span className="wb-dot" style={dotColor ? { background: dotColor } : undefined} />
          {connectedLabel}
        </span>
        <Link href="/accounts" className="wb-conn-action">
          <Icon name="plus" size={14} />
          <span>{connected ? "Reconnect" : "Connect account"}</span>
        </Link>
        <div className="wb-search">
          <Icon name="search" size={14} />
          <input type="text" disabled placeholder="Search arrives with the data pages" aria-label="Search (not available yet)" />
        </div>
      </div>

      <div className="wb-header-right">
        <div className="wb-lastscan" title="Local time when the last analysis attempt in this tab finished">
          <span className="wb-dot" style={{ width: 6, height: 6, background: lastAnalysis?.ok ? "var(--wb-green)" : undefined }} />
          <span>Last analysis:</span>
          <b>{lastAnalysis ? formatTime(lastAnalysis.at) : "none yet"}</b>
        </div>
        <div className="wb-dropdown-wrap" ref={wrapRef}>
          <button
            type="button"
            className="wb-iconbtn"
            aria-label={`Scan notices (${notices.length})`}
            aria-expanded={noticesOpen}
            aria-haspopup="true"
            onClick={() => setNoticesOpen((open) => !open)}
          >
            <Icon name="bell" />
            {notices.length > 0 ? <span className="wb-pip" /> : null}
          </button>
          {noticesOpen ? (
            <div className="wb-dropdown" role="region" aria-label="Scan notices">
              <div className="wb-dropdown-head">
                <span className="wb-dropdown-title">Scan notices</span>
                {notices.length > 0 ? <span className="wb-dropdown-count">{notices.length} active</span> : null}
              </div>
              {notices.length === 0 ? (
                <div className="wb-dropdown-empty">No notices. Notices list failed or incomplete checks from the latest analysis in this session.</div>
              ) : (
                notices.map((notice) => (
                  <div key={notice.id} className={`wb-dropdown-item wb-sev-${notice.severity}`}>
                    <strong>{notice.title}</strong>
                    {notice.detail ? <p>{notice.detail}</p> : null}
                  </div>
                ))
              )}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
