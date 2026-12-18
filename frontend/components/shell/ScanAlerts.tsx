'use client';

import { useEffect, useRef, useState } from "react";
import type { FocusEvent } from "react";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Icon } from "../icons";

// Bell menu. Lists only failed or incomplete checks of the active scan (scanStatus entries whose
// status is not "scanned"). Opens with Enter or Space, closes with Esc (focus returns to the bell),
// on outside click, and when keyboard focus leaves the menu.
export function ScanAlerts() {
  const { notices } = useWorkbench();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget as Node | null;
    if (open && next && wrapRef.current && !wrapRef.current.contains(next)) setOpen(false);
  }

  return (
    <div className="wb-dropdown-wrap" ref={wrapRef} onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        className="wb-iconbtn"
        aria-label={`Scan alerts (${notices.length})`}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="wb-alerts-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="bell" />
        {notices.length > 0 ? <span className="wb-pip" /> : null}
      </button>
      {open ? (
        <div id="wb-alerts-menu" className="wb-dropdown" role="region" aria-label="Scan alerts">
          <div className="wb-dropdown-head">
            <span className="wb-dropdown-title">Scan alerts</span>
            {notices.length > 0 ? <span className="wb-dropdown-count">{notices.length} active</span> : null}
          </div>
          {notices.length === 0 ? (
            <div className="wb-dropdown-empty">No scan alerts. This list shows failed or incomplete checks from the active scan.</div>
          ) : (
            notices.map((notice) => (
              <div key={notice.id} className="wb-dropdown-item wb-sev-warn">
                <strong>{notice.title}</strong>
                {notice.detail ? <p>{notice.detail}</p> : null}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
