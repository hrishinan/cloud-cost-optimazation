// Scan requests to the backend, and the ONE place where the backend's snake_case responses are
// mapped to the app's camelCase types (lib/types.ts). Components never see snake_case.
//
// Credentials only exist as arguments of these functions. They are sent in the request body and
// are never stored, returned, logged or put in a URL. Error text shown to the user comes from the
// backend's sanitised `detail` or from the fixed strings below; submitted values are never echoed.

import { API, apiErrorMessage, readJson } from "./api";
import type {
  CostSummary, Finding, Resource, ScanSession, ScanStatusEntry,
} from "./types";

export type AwsScanRequest = {
  provider: "AWS";
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  // "all" scans every enabled region; a list scans only those regions that are enabled.
  regions: "all" | string[];
};

// GCP always needs a service account key. The server-default (ADC) path is not offered.
export type GcpScanRequest = {
  provider: "GCP";
  projectId: string;
  billingTable: string;
  serviceAccountJson: string;
};

export type ScanRequest = AwsScanRequest | GcpScanRequest;

// What the context turns into a ScanSession (it adds the id and the scan time).
export type ScanData = Omit<ScanSession, "id" | "scannedAt">;

// Why a credential check failed. The backend sends one of these as `code` with a fixed message.
export type AuthCode = "expired" | "invalid_key" | "bad_secret" | "auth_failed";
const AUTH_CODES: ReadonlySet<string> = new Set(["expired", "invalid_key", "bad_secret", "auth_failed"]);

// Checks that did not end as "scanned", out of all checks reported. null when everything completed.
export type IncompleteChecks = { count: number; total: number };

export type ScanOutcome =
  | { ok: false; message: string; code?: AuthCode }
  | { ok: true; data: ScanData; warnings: string[]; incomplete: IncompleteChecks | null };

export function incompleteChecks(statuses: ScanStatusEntry[]): IncompleteChecks | null {
  const count = statuses.filter((item) => item.status !== "scanned").length;
  return count > 0 ? { count, total: statuses.length } : null;
}

// The inventory call can take up to the backend's deadline (120 s by default). Give up after 150 s.
export const INVENTORY_TIMEOUT_MS = 150_000;
export const TOO_LONG_MESSAGE = "The scan took too long. Try specific regions.";
const NETWORK_MESSAGE = "Could not reach the backend. Check that it is running and try again.";
const REGION_CODE = /^[a-z]{2}(-[a-z]+)+-\d$/;

// ---------------------------------------------------------------------------
// Mapping helpers: backend JSON (snake_case) -> app types (camelCase)
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const objects = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const textOr = (value: unknown, fallback: string): string => (typeof value === "string" ? value : fallback);
const numberOr = (value: unknown, fallback: number): number => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

function mapTags(value: unknown): Record<string, string> {
  const tags: Record<string, string> = {};
  if (isObject(value)) for (const [key, tag] of Object.entries(value)) if (typeof tag === "string") tags[key] = tag;
  return tags;
}

function mapResource(raw: Json): Resource {
  return {
    id: textOr(raw.id, ""),
    arn: text(raw.arn),
    name: text(raw.name),
    service: textOr(raw.service, ""),
    resourceType: textOr(raw.resource_type, ""),
    region: textOr(raw.region, "unknown"),
    state: text(raw.state),
    size: text(raw.size),
    createdAt: text(raw.created_at),
    tags: mapTags(raw.tags),
    findingIds: strings(raw.finding_ids),
  };
}

function mapFinding(raw: Json): Finding {
  return {
    id: textOr(raw.id, ""),
    // GCP findings have no resource_id or region: the finding id is the VM name.
    resourceId: textOr(raw.resource_id, textOr(raw.id, "")),
    region: text(raw.region),
    service: textOr(raw.service, ""),
    title: textOr(raw.title, ""),
    detail: textOr(raw.detail, ""),
    action: textOr(raw.action, ""),
    risk: textOr(raw.risk, ""),
    estimatedMonthlySaving: numberOrNull(raw.estimated_monthly_saving),
  };
}

function mapStatus(raw: Json): ScanStatusEntry {
  return {
    region: text(raw.region),
    service: textOr(raw.service, ""),
    status: textOr(raw.status, "error"),
    errorCode: text(raw.error_code),
    reason: text(raw.reason),
    message: text(raw.message),
    zones: numberOrNull(raw.zones),
  };
}

function mapInventoryCost(raw: unknown): CostSummary | null {
  if (!isObject(raw)) return null;
  return {
    currency: textOr(raw.currency, "USD"),
    periodStart: textOr(raw.period_start, ""),
    periodEnd: textOr(raw.period_end, ""),
    periodNote: text(raw.period_note),
    total: numberOr(raw.total, 0),
    byService: objects(raw.by_service).map((item) => ({ service: textOr(item.service, ""), amount: numberOr(item.amount, 0) })),
    byRegion: objects(raw.by_region).map((item) => ({ region: textOr(item.region, "global"), amount: numberOr(item.amount, 0) })),
    daily: objects(raw.daily).map((item) => ({ date: textOr(item.date, ""), amount: numberOr(item.amount, 0) })),
    source: "AWS Cost Explorer",
    note: "Billing data can be delayed. This is billed usage, not a live resource meter.",
  };
}

// The older GCP cost response: month to date by service and by day, no region split.
function mapGcpCost(raw: Json): CostSummary {
  const period = isObject(raw.period) ? raw.period : {};
  return {
    currency: textOr(raw.currency, "USD"),
    periodStart: textOr(period.start, ""),
    periodEnd: textOr(period.end_exclusive, ""),
    periodNote: null,
    total: numberOr(raw.total, 0),
    byService: objects(raw.services).map((item) => ({ service: textOr(item.service, ""), amount: numberOr(item.amount, 0) })),
    byRegion: [],
    daily: objects(raw.daily).map((item) => ({ date: textOr(item.date, ""), amount: numberOr(item.amount, 0) })),
    source: text(raw.source),
    note: text(raw.note),
  };
}

// ---------------------------------------------------------------------------
// AWS: one request to POST /api/cloud/aws/inventory
// ---------------------------------------------------------------------------

export function mapInventory(raw: Json, accountFallback: string): { data: ScanData; warnings: string[]; incomplete: IncompleteChecks | null } {
  const requested = raw.regions_requested;
  const statuses = objects(raw.scan_status).map(mapStatus);
  const cost = mapInventoryCost(raw.cost);
  const accountId = textOr(raw.account_id, accountFallback);
  const data: ScanData = {
    provider: "AWS",
    accountLabel: accountId,
    accountId,
    regionsRequested: Array.isArray(requested) ? strings(requested) : "all",
    regionsScanned: strings(raw.regions_scanned),
    resources: objects(raw.resources).map(mapResource),
    findings: objects(raw.findings).map(mapFinding),
    cost,
    scanStatus: statuses,
    truncated: raw.truncated === true,
    durationMs: numberOrNull(raw.duration_ms),
  };
  const warnings: string[] = [];
  if (!cost) warnings.push("Cost data was not returned. See Scan check details.");
  return { data, warnings, incomplete: incompleteChecks(statuses) };
}

export async function scanAws(request: AwsScanRequest, options: { timeoutMs?: number } = {}): Promise<ScanOutcome> {
  const accessKeyId = request.accessKeyId.trim();
  const secretAccessKey = request.secretAccessKey.trim();
  const sessionToken = request.sessionToken.trim();
  if (!accessKeyId || !secretAccessKey) return { ok: false, message: "Enter the access key ID and the secret access key." };
  // Temporary credentials (ASIA...) need the session token. Block before any request is made.
  if (accessKeyId.startsWith("ASIA") && !sessionToken) {
    return { ok: false, message: "Temporary credentials need the matching session token." };
  }
  let regions: "all" | string[] = "all";
  if (request.regions !== "all") {
    regions = [...new Set(request.regions)];
    if (regions.length === 0) return { ok: false, message: "Select at least one region." };
    if (regions.some((code) => !REGION_CODE.test(code))) return { ok: false, message: "A selected region code is not valid." };
  }

  const body = {
    access_key_id: accessKeyId,
    secret_access_key: secretAccessKey,
    regions,
    ...(sessionToken ? { session_token: sessionToken } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? INVENTORY_TIMEOUT_MS);
  let ok = false;
  let data: Json | null = null;
  try {
    const response = await fetch(`${API}/cloud/aws/inventory`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    ok = response.ok;
    data = await readJson(response);
  } catch {
    // An aborted request rejects with an AbortError; any other rejection means no connection.
    return { ok: false, message: controller.signal.aborted ? TOO_LONG_MESSAGE : NETWORK_MESSAGE };
  } finally {
    clearTimeout(timer);
  }
  // Aborting while the body was being read makes readJson return null.
  if (controller.signal.aborted) return { ok: false, message: TOO_LONG_MESSAGE };
  if (!ok || !data) {
    // A failed credential check carries a `code` and a fixed message: both are passed on as they are.
    const code = typeof data?.code === "string" && AUTH_CODES.has(data.code) ? (data.code as AuthCode) : undefined;
    return { ok: false, message: apiErrorMessage(data?.detail, "AWS scan failed."), ...(code ? { code } : {}) };
  }

  const mapped = mapInventory(data, "");
  return { ok: true, ...mapped };
}

// ---------------------------------------------------------------------------
// GCP: connect, then costs and recommendations (unchanged endpoints)
// ---------------------------------------------------------------------------

type PostResult = { ok: boolean; data: Json | null; network: boolean };

async function post(path: string, body: unknown): Promise<PostResult> {
  try {
    const response = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: response.ok, data: await readJson(response), network: false };
  } catch {
    return { ok: false, data: null, network: true };
  }
}

function failure(result: PostResult, fallback: string): string {
  return result.network ? NETWORK_MESSAGE : apiErrorMessage(result.data?.detail, fallback);
}

export async function scanGcp(request: GcpScanRequest): Promise<ScanOutcome> {
  const projectId = request.projectId.trim();
  const billingTable = request.billingTable.trim();
  const rawKey = request.serviceAccountJson.trim();
  if (projectId.length < 3) return { ok: false, message: "Enter the GCP project ID." };
  if (!rawKey) return { ok: false, message: "A service account JSON key is required." };

  let serviceAccountKey: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawKey);
    if (!isObject(parsed) || parsed.type !== "service_account") throw new Error("not a service account key");
    serviceAccountKey = parsed;
  } catch {
    // Fixed text only: the parser's message could quote part of the key.
    return { ok: false, message: "Invalid service account JSON. Paste the complete, unmodified key file." };
  }

  const body = { project_id: projectId, billing_export_table: billingTable || null, service_account_key: serviceAccountKey };
  const connect = await post("/cloud/gcp/connect", body);
  if (!connect.ok || !connect.data) return { ok: false, message: failure(connect, "GCP connection failed.") };

  const [costResult, scanResult] = await Promise.all([post("/cloud/gcp/costs", body), post("/cloud/gcp/recommendations", body)]);
  const cost = costResult.ok && costResult.data ? mapGcpCost(costResult.data) : null;
  const costsError = cost ? null : failure(costResult, "Could not load GCP billing data.");
  const scan = scanResult.ok ? scanResult.data : null;
  const scanError = scan ? null : failure(scanResult, "Could not scan GCP resources.");
  if (!cost && !scan) return { ok: false, message: [costsError, scanError].filter(Boolean).join(" ") };

  // Requests that failed outright are incomplete checks. The message is the backend's text.
  const scanStatus: ScanStatusEntry[] = objects(scan?.scan_status).map(mapStatus);
  if (!scan) scanStatus.push({ region: null, service: "Resource scan", status: "request_failed", errorCode: null, reason: null, message: scanError, zones: null });
  if (!cost) scanStatus.push({ region: null, service: "Cost data", status: "request_failed", errorCode: null, reason: null, message: costsError, zones: null });

  const data: ScanData = {
    provider: "GCP",
    accountLabel: projectId,
    accountId: projectId,
    regionsRequested: "all",
    regionsScanned: [],
    resources: [],
    findings: objects(scan?.findings).map(mapFinding),
    cost,
    scanStatus,
    truncated: false,
    durationMs: null,
  };
  return {
    ok: true,
    data,
    warnings: [costsError, scanError].filter((item): item is string => Boolean(item)),
    incomplete: incompleteChecks(scanStatus),
  };
}
