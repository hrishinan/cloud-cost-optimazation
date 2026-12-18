import { describeRegionsShort } from "./regions";
import type { Provider, ScanSession } from "./types";

// Provider dot colours from the mockup (AWS amber, GCP blue).
export const PROVIDER_DOT: Record<Provider, string> = {
  AWS: "var(--wb-amber)",
  GCP: "var(--wb-blue)",
  Azure: "var(--wb-text-mut)",
};

// "12m ago" style text. `scannedAt` is an ISO 8601 UTC timestamp.
export function formatRelative(scannedAt: string, nowMs: number): string {
  const then = Date.parse(scannedAt);
  if (Number.isNaN(then)) return "unknown";
  const minutes = Math.max(0, Math.floor((nowMs - then) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

// "12m ago (UTC)" for the header, as in the mockup.
export function formatAgo(scannedAt: string, nowMs: number): string {
  const text = formatRelative(scannedAt, nowMs);
  return text === "unknown" ? text : `${text} (UTC)`;
}

// "2025-01-31 10:42:03 UTC" for tooltips.
export function formatUtc(scannedAt: string): string {
  const then = new Date(scannedAt);
  if (Number.isNaN(then.getTime())) return "unknown time";
  return `${then.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

// Option text for the account switcher: "AWS · 123456789012 · all regions".
// When the same account and regions were scanned more than once, the scan time is added.
export function sessionOptionLabel(session: ScanSession, all: ScanSession[]): string {
  const base = [session.provider, session.accountLabel, describeRegionsShort(session)].join(" · ");
  const duplicates = all.filter(
    (other) => other.provider === session.provider && other.accountId === session.accountId
      && describeRegionsShort(other) === describeRegionsShort(session),
  );
  return duplicates.length > 1 ? `${base} · ${session.scannedAt.slice(11, 16)} UTC` : base;
}
