// Shared frontend types. Moved unchanged from app/page.tsx (Stage 1 extraction).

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
export type ScanData = { findings: Finding[]; scan_status: { service: string; status: string; message?: string; zones?: number }[]; supported_checks: string[]; note: string };
