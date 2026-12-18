// Shared frontend types.

export type Provider = "AWS" | "GCP" | "Azure";
export type ServiceCost = { service: string; amount: number; currency: string };
export type DailyCost = { date: string; amount: number };
export type Finding = {
  id: string; service: string; title: string; detail: string;
  action: string; risk: string; estimated_monthly_saving: number | null;
};
export type CostData = {
  period: { start: string; end_exclusive: string };
  total: number; currency: string; services: ServiceCost[];
  daily: DailyCost[]; source: string; note: string;
};
export type ScanStatusEntry = { service: string; status: string; message?: string; zones?: number };
export type ScanData = { findings: Finding[]; scan_status: ScanStatusEntry[]; supported_checks: string[]; note: string };

// One completed scan, kept in memory for the browser tab only (decision D-UI-1).
// It holds results, never credentials: no access key, secret, session token, service-account key,
// ARN or request body is part of this type, and nothing here may be added from the connect form.
export type ScanSession = {
  id: string;
  provider: Provider;
  // Display name. The backend returns no friendly name, so this equals accountId today.
  accountLabel: string;
  // AWS account ID or GCP project ID.
  accountId: string;
  // AWS region that was scanned. null for GCP (the scan lists zones project-wide).
  region: string | null;
  // UTC timestamp (ISO 8601) taken in the browser when the scan finished.
  scannedAt: string;
  // null when the cost request failed or was not possible (for example no GCP billing table).
  costs: CostData | null;
  findings: Finding[];
  scanStatus: ScanStatusEntry[];
};
