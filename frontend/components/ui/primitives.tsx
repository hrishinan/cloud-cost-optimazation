import type { ReactNode } from "react";
import { Icon } from "../icons";

export function Panel({ children, className = "", padded = false }: { children: ReactNode; className?: string; padded?: boolean }) {
  return <section className={`wb-panel${padded ? " wb-panel-pad" : ""}${className ? ` ${className}` : ""}`}>{children}</section>;
}

export type BadgeTone = "default" | "green" | "amber" | "cyan" | "blue" | "red";

export function Badge({ children, tone = "default", title }: { children: ReactNode; tone?: BadgeTone; title?: string }) {
  const toneClass = tone === "default" ? "" : ` wb-badge-${tone}`;
  return <span className={`wb-badge${toneClass}`} title={title}>{children}</span>;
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

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="wb-empty">{children}</div>;
}
