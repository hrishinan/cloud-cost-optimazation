// Shared frontend types. All property names are camelCase. The backend's snake_case responses are
// mapped into these types in one place only: lib/scan.ts.

export type Provider = "AWS" | "GCP" | "Azure";

export type Resource = {
  id: string;
  arn: string | null;
  name: string | null;
  service: string;
  resourceType: string;
  // An AWS region code, "global", or "unknown" (an S3 bucket whose location could not be read).
  region: string;
  state: string | null;
  size: string | null;
  createdAt: string | null;
  tags: Record<string, string>;
  findingIds: string[];
};

export type Finding = {
  id: string;
  resourceId: string;
  // null for GCP findings, which are not region-scoped.
  region: string | null;
  service: string;
  title: string;
  detail: string;
  action: string;
  risk: string;
  estimatedMonthlySaving: number | null;
};

export type CostSummary = {
  currency: string;
  periodStart: string;
  // Exclusive end date.
  periodEnd: string;
  periodNote: string | null;
  total: number;
  byService: { service: string; amount: number }[];
  // Empty for GCP: the billing export is not split by region here.
  byRegion: { region: string; amount: number }[];
  daily: { date: string; amount: number }[];
  source: string | null;
  note: string | null;
};

export type ScanStatusEntry = {
  // null for GCP checks, which are not region-scoped.
  region: string | null;
  service: string;
  status: string;
  // AWS error code only (never a message).
  errorCode: string | null;
  reason: string | null;
  // Free text from the GCP backend or this app's own failed-request entries.
  message: string | null;
  zones: number | null;
};

export type RegionsRequested = "all" | string[];

// One completed scan, kept in memory for the browser tab only (decision D-UI-1).
// It holds results, never credentials: no access key, secret, session token, service-account key,
// ARN of the caller or request body is part of this type, and nothing here may be added from the
// connect form.
export type ScanSession = {
  id: string;
  provider: Provider;
  // Display name. The backend returns no friendly name, so this equals accountId today.
  accountLabel: string;
  // AWS account ID or GCP project ID.
  accountId: string;
  regionsRequested: RegionsRequested;
  // Regions that were attempted (see scanStatus for each outcome). Empty for GCP.
  regionsScanned: string[];
  // UTC timestamp (ISO 8601) taken in the browser when the scan finished.
  scannedAt: string;
  resources: Resource[];
  findings: Finding[];
  // null when cost data was not returned.
  cost: CostSummary | null;
  scanStatus: ScanStatusEntry[];
  // True when the backend cut the resource list at its limit.
  truncated: boolean;
  durationMs: number | null;
};
