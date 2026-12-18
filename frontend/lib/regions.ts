import type { ScanSession } from "./types";

// Region filter helpers. Filtering happens in the browser on results that are already loaded.
// It never calls the backend and never needs credentials.

export const ALL_REGIONS = "all";
export const GLOBAL_REGION = "global";
export const UNKNOWN_REGION = "unknown";

// Offered in the AWS form for "Specific regions". The backend reports any code that is not enabled
// for the account as skipped.
export const COMMON_REGIONS = [
  "us-east-1", "us-east-2", "us-west-1", "us-west-2",
  "ca-central-1", "sa-east-1",
  "eu-west-1", "eu-west-2", "eu-west-3", "eu-central-1", "eu-north-1", "eu-south-1",
  "ap-south-1", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-northeast-2", "ap-northeast-3",
  "me-south-1", "af-south-1",
] as const;

export function regionLabel(code: string): string {
  if (code === ALL_REGIONS) return "All regions";
  if (code === GLOBAL_REGION) return "Global";
  if (code === UNKNOWN_REGION) return "Unknown region";
  return code;
}

function rank(code: string): number {
  if (code === GLOBAL_REGION) return 1;
  if (code === UNKNOWN_REGION) return 2;
  return 0;
}

// Real regions first (alphabetical), then Global, then Unknown region.
export function compareRegions(a: string, b: string): number {
  return rank(a) - rank(b) || a.localeCompare(b);
}

export function sortRegions(codes: Iterable<string>): string[] {
  return [...new Set(codes)].sort(compareRegions);
}

export type RegionOption = { value: string; label: string };

// Options for the header filter: "All regions", each scanned region, then Global and Unknown
// region when the session has anything under them. GCP sessions are not region-scoped: no options.
export function regionOptions(session: ScanSession | null): RegionOption[] {
  if (!session || session.provider !== "AWS") return [];
  const hasGlobal =
    session.resources.some((item) => item.region === GLOBAL_REGION) ||
    (session.cost?.byRegion.some((item) => item.region === GLOBAL_REGION) ?? false) ||
    session.scanStatus.some((item) => item.region === GLOBAL_REGION);
  const hasUnknown = session.resources.some((item) => item.region === UNKNOWN_REGION);
  const codes = session.regionsScanned.filter((code) => rank(code) === 0);
  if (hasGlobal) codes.push(GLOBAL_REGION);
  if (hasUnknown) codes.push(UNKNOWN_REGION);
  return [
    { value: ALL_REGIONS, label: regionLabel(ALL_REGIONS) },
    ...sortRegions(codes).map((code) => ({ value: code, label: regionLabel(code) })),
  ];
}

// The region filter of one scan. Filters are stored per session id, so a scan that has no entry
// (every new scan) starts on "All regions", and switching back to a scan restores its own choice.
export function filterForSession(filters: Record<string, string>, sessionId: string | null): string {
  return (sessionId && filters[sessionId]) || ALL_REGIONS;
}

export function matchesRegion(filter: string, region: string | null): boolean {
  return filter === ALL_REGIONS || region === filter;
}

// "All enabled regions (17)", "us-east-1, eu-west-1" or "Project-wide".
export function describeRegions(session: ScanSession): string {
  if (session.provider !== "AWS") return "Project-wide";
  if (session.regionsRequested === "all") return `All enabled regions (${session.regionsScanned.length})`;
  return session.regionsRequested.join(", ");
}

// Shorter form for the account switcher.
export function describeRegionsShort(session: ScanSession): string {
  if (session.provider !== "AWS") return "project-wide";
  if (session.regionsRequested === "all") return "all regions";
  const codes = session.regionsRequested;
  return codes.length <= 2 ? codes.join(", ") : `${codes.slice(0, 2).join(", ")} +${codes.length - 2}`;
}

export type RegionRow = { region: string; resources: number; findings: number; cost: number | null };

// One row per region for the "Resources by region" summary: resource and finding counts from the
// scan and cost from Cost Explorer. Regions that were scanned but have nothing still get a row.
export function summarizeRegions(session: ScanSession): RegionRow[] {
  const rows = new Map<string, RegionRow>();
  const row = (region: string): RegionRow => {
    let existing = rows.get(region);
    if (!existing) {
      existing = { region, resources: 0, findings: 0, cost: session.cost ? 0 : null };
      rows.set(region, existing);
    }
    return existing;
  };
  session.regionsScanned.forEach((region) => row(region));
  session.resources.forEach((item) => { row(item.region).resources += 1; });
  session.findings.forEach((item) => { if (item.region) row(item.region).findings += 1; });
  session.cost?.byRegion.forEach((item) => { row(item.region).cost = item.amount; });
  return sortRegions(rows.keys()).map((region) => rows.get(region) as RegionRow);
}
