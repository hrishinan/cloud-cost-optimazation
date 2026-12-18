'use client';

import Link from "next/link";
import type { ReactNode } from "react";
import { useElapsedSeconds } from "../../lib/useElapsed";
import { Icon } from "../icons";
import { Notice } from "../ui/primitives";

// Pieces shared by the AWS and GCP connect forms.

export const GUIDANCE = "Use a dedicated identity with read-only permissions.";
export const AWS_COST_NOTE = "Each scan makes AWS Cost Explorer API requests (about $0.01 each).";

export function CredentialNotice() {
  return (
    <Notice title="Credentials" icon="info">
      They are sent with the scan request only. This app does not store them, and the secret fields are
      cleared after every attempt. The local setup uses HTTP on localhost, so do not use it over a network.
    </Notice>
  );
}

// Submit button with spinner. Disabled while a scan runs, so it cannot be submitted twice.
// `blocked` disables it for a validation reason (explained next to the field) without a spinner.
export function ScanButton({ busy, blocked = false, children }: { busy: boolean; blocked?: boolean; children: ReactNode }) {
  const elapsed = useElapsedSeconds(busy);
  return (
    <button type="submit" className="wb-btn wb-btn-primary wb-btn-lg" disabled={busy || blocked} aria-busy={busy}>
      {busy ? <span className="wb-spinner" aria-hidden="true" /> : <Icon name="search" size={14} />}
      {busy ? `Scanning… ${elapsed}s` : children}
    </button>
  );
}

// Both regions are always mounted so screen readers announce changes: errors assertively, the
// result politely. Text comes only from the backend's sanitised messages or fixed strings.
export function FormStatus({ error, done, warnings }: { error: string; done: boolean; warnings: string[] }) {
  return (
    <>
      <div className="wb-form-error" role="alert" aria-live="assertive">{error}</div>
      <div className="wb-form-ok" role="status" aria-live="polite">
        {done ? (
          <>
            <span>Scan added to this session.</span>{" "}
            <Link className="wb-link" href="/investigate">Open Investigate →</Link>
            {warnings.length > 0 ? (
              <ul className="wb-form-warnings">
                {warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
