// Scan requests to the backend. The fetch logic and payloads are moved from the old
// useCloudConnection hook (connect, then costs and recommendations in parallel).
//
// Credentials only exist as arguments of these functions. They are sent in the request body and
// are never stored, returned, logged or put in a URL. Error text shown to the user comes from the
// backend's sanitised `detail` or from the fixed strings below; submitted values are never echoed.

import { API, apiErrorMessage, readJson } from "./api";
import type { CostData, ScanData } from "./types";

export type AwsScanRequest = {
  provider: "AWS";
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  region: string;
};

// GCP always needs a service account key. The server-default (ADC) path is not offered.
export type GcpScanRequest = {
  provider: "GCP";
  projectId: string;
  billingTable: string;
  serviceAccountJson: string;
};

export type ScanRequest = AwsScanRequest | GcpScanRequest;

export type ScanOutcome =
  | { ok: false; message: string }
  | {
      ok: true;
      identity: string;
      region: string | null;
      costs: CostData | null;
      costsError: string | null;
      scan: ScanData | null;
      scanError: string | null;
    };

const NETWORK_MESSAGE = "Could not reach the backend. Check that it is running and try again.";

type PostResult = { ok: boolean; data: Record<string, unknown> | null; network: boolean };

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

async function collect(
  providerPath: "aws" | "gcp",
  body: unknown,
  labels: { costs: string; scan: string },
) {
  const [costResult, scanResult] = await Promise.all([
    post(`/cloud/${providerPath}/costs`, body),
    post(`/cloud/${providerPath}/recommendations`, body),
  ]);
  const costsOk = costResult.ok && costResult.data !== null;
  const scanOk = scanResult.ok && scanResult.data !== null;
  return {
    costs: costsOk ? (costResult.data as unknown as CostData) : null,
    costsError: costsOk ? null : failure(costResult, labels.costs),
    scan: scanOk ? (scanResult.data as unknown as ScanData) : null,
    scanError: scanOk ? null : failure(scanResult, labels.scan),
  };
}

export async function scanAws(request: AwsScanRequest): Promise<ScanOutcome> {
  const accessKeyId = request.accessKeyId.trim();
  const secretAccessKey = request.secretAccessKey.trim();
  const sessionToken = request.sessionToken.trim();
  const region = request.region.trim();
  if (!accessKeyId || !secretAccessKey) return { ok: false, message: "Enter the access key ID and the secret access key." };
  if (!region) return { ok: false, message: "Enter an AWS region." };
  // Temporary credentials (ASIA...) need the session token. Block before any request is made.
  if (accessKeyId.startsWith("ASIA") && !sessionToken) {
    return { ok: false, message: "Temporary credentials need the matching session token." };
  }

  const body = {
    access_key_id: accessKeyId,
    secret_access_key: secretAccessKey,
    region,
    ...(sessionToken ? { session_token: sessionToken } : {}),
  };
  const connect = await post("/cloud/aws/connect", body);
  if (!connect.ok || !connect.data) return { ok: false, message: failure(connect, "AWS connection failed.") };

  const results = await collect("aws", body, { costs: "Could not load AWS billing data.", scan: "Could not scan AWS resources." });
  return { ok: true, identity: String(connect.data.account_id ?? ""), region, ...results };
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
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || (parsed as Record<string, unknown>).type !== "service_account") {
      throw new Error("not a service account key");
    }
    serviceAccountKey = parsed as Record<string, unknown>;
  } catch {
    // Fixed text only: the parser's message could quote part of the key.
    return { ok: false, message: "Invalid service account JSON. Paste the complete, unmodified key file." };
  }

  const body = { project_id: projectId, billing_export_table: billingTable || null, service_account_key: serviceAccountKey };
  const connect = await post("/cloud/gcp/connect", body);
  if (!connect.ok || !connect.data) return { ok: false, message: failure(connect, "GCP connection failed.") };

  const results = await collect("gcp", body, { costs: "Could not load GCP billing data.", scan: "Could not scan GCP resources." });
  return { ok: true, identity: projectId, region: null, ...results };
}
