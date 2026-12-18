import type { ReactNode } from "react";
import { Icon } from "../icons";

export function Panel({ children, className = "", padded = false, id, label }: { children: ReactNode; className?: string; padded?: boolean; id?: string; label?: string }) {
  // With an id and label, the panel can be a scroll and focus target (tabIndex -1: focus by code only).
  return (
    <section id={id} aria-label={label} tabIndex={id ? -1 : undefined} className={`wb-panel${padded ? " wb-panel-pad" : ""}${className ? ` ${className}` : ""}`}>
      {children}
    </section>
  );
}

export type BadgeTone = "default" | "green" | "amber" | "cyan" | "blue" | "red";

export function Badge({ children, tone = "default", title, ariaLabel, role }: {
  children: ReactNode; tone?: BadgeTone; title?: string; ariaLabel?: string; role?: string;
}) {
  const toneClass = tone === "default" ? "" : ` wb-badge-${tone}`;
  return <span className={`wb-badge${toneClass}`} title={title} aria-label={ariaLabel} role={role}>{children}</span>;
}

export function PlannedBadge() {
  return <Badge tone="amber" title="Not implemented yet">Planned</Badge>;
}

export function PageHeader({ title, description, badges }: { title: string; description?: string; badges?: ReactNode }) {
  return (
    <div className="wb-page-head">
      <div>
        <div className="wb-page-title-row">
          <h1>{title}</h1>
          {badges}
        </div>
        {description ? <p>{description}</p> : null}
      </div>
    </div>
  );
}

export function Notice({ title, children, icon = "info" }: { title: string; children: ReactNode; icon?: "info" | "alert-triangle" }) {
  return (
    <div className="wb-notice" role="note">
      <Icon name={icon} size={16} />
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}

// Centred, muted, monospace message, as the mockup's empty rows and panels (lines 1483, 2124, 2195).
export function EmptyState({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="wb-empty">
      {title ? <strong className="wb-empty-title">{title}</strong> : null}
      <p>{children}</p>
      {action ? <div className="wb-empty-action">{action}</div> : null}
    </div>
  );
}
