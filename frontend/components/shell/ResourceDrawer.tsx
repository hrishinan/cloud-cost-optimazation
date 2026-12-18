'use client';

import { useEffect, useRef } from "react";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Icon } from "../icons";

// Slide-over drawer foundation. Pages open it with openDrawer({ title, subtitle, tag, body }).
// Nothing is rendered inside it until a page supplies content.
export function ResourceDrawer() {
  const { drawer, closeDrawer } = useWorkbench();
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = drawer !== null;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeDrawer(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [open, closeDrawer]);

  return (
    <>
      {open ? <div className="wb-drawer-backdrop" onClick={closeDrawer} /> : null}
      <aside
        className={`wb-drawer${open ? " is-open" : ""}`}
        role="dialog"
        aria-modal={open}
        aria-hidden={!open}
        aria-label={drawer?.title ?? "Details"}
      >
        <div className="wb-drawer-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {drawer?.tag ? <span className="wb-badge wb-badge-blue">{drawer.tag}</span> : null}
              <h2>{drawer?.title}</h2>
            </div>
            {drawer?.subtitle ? <div className="wb-drawer-sub">{drawer.subtitle}</div> : null}
          </div>
          <button ref={closeRef} type="button" className="wb-iconbtn" aria-label="Close details" onClick={closeDrawer}>
            <Icon name="x" />
          </button>
        </div>
        <div className="wb-drawer-body">{drawer?.body}</div>
      </aside>
    </>
  );
}
