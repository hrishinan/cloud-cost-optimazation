// Connection state and AWS/GCP connect logic. Moved verbatim from the Home component in app/page.tsx
// (Stage 1 extraction). Behaviour, request payloads and credential clearing are unchanged.
import { useState } from "react";
import type { CostData, Provider, ScanData } from "../lib/types";
import { API, apiErrorMessage, readJson } from "../lib/api";
import { isAvailable } from "../lib/providers";

export function useCloudConnection() {
  const [provider, setProvider] = useState<Provider | null>(null);
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  // Held in component state only (never written to localStorage, sessionStorage or cookies).
  const [sessionToken, setSessionToken] = useState("");
  const [region, setRegion] = useState("ap-south-1");
  const [loading, setLoading] = useState(false);
  // Results are tagged with the provider that produced them (resultsProvider) and are only
  // exposed below when it matches the currently selected provider.
  const [resultsProvider, setResultsProvider] = useState<Provider | null>(null);
  const [rawMessage, setMessage] = useState("");
  const [rawAccountId, setAccountId] = useState("");
  const [rawCosts, setCosts] = useState<CostData | null>(null);
  const [rawScan, setScan] = useState<ScanData | null>(null);
  const [rawCostError, setCostError] = useState("");
  const resultsMatch = resultsProvider === provider;
  const message = resultsMatch ? rawMessage : "";
  const accountId = resultsMatch ? rawAccountId : "";
  const costs = resultsMatch ? rawCosts : null;
  const scan = resultsMatch ? rawScan : null;
  const costError = resultsMatch ? rawCostError : "";
  const [gcpProjectId, setGcpProjectId] = useState("");
  const [gcpBillingTable, setGcpBillingTable] = useState("");
  const [gcpServiceAccountKey, setGcpServiceAccountKey] = useState("");

  // Guard in code (not only the HTML disabled attribute): unavailable providers cannot be selected.
  function selectProvider(id: Provider) {
    if (loading || !isAvailable(id)) return;
    setProvider(id);
  }

  async function connectAWS() {
    setLoading(true);
    setMessage("");
    setCostError("");
    setCosts(null);
    setScan(null);
    setAccountId("");
    setResultsProvider("AWS");
    try {
      const trimmedToken = sessionToken.trim();
      const credentials = {
        access_key_id: accessKeyId, secret_access_key: secretAccessKey, region,
        ...(trimmedToken ? { session_token: trimmedToken } : {}),
      };
      const connectResponse = await fetch(`${API}/cloud/aws/connect`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials),
      });
      const connectData = await readJson(connectResponse);
      if (!connectResponse.ok || !connectData) throw new Error(apiErrorMessage(connectData?.detail, "AWS connection failed"));
      setAccountId(String(connectData.account_id ?? ""));
      setMessage(`Connected successfully. AWS Account: ${String(connectData.account_id ?? "")}`);

      const [costResponse, scanResponse] = await Promise.all([
        fetch(`${API}/cloud/aws/costs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) }),
        fetch(`${API}/cloud/aws/recommendations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) }),
      ]);
      const costData = await readJson(costResponse);
      const scanData = await readJson(scanResponse);
      if (costResponse.ok && costData) setCosts(costData as unknown as CostData);
      else setCostError(apiErrorMessage(costData?.detail, "Could not load AWS billing data."));
      if (scanResponse.ok && scanData) setScan(scanData as unknown as ScanData);
      else setCostError((old) => [old, apiErrorMessage(scanData?.detail, "Could not scan AWS resources.")].filter(Boolean).join(" "));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "AWS connection failed");
    } finally {
      // Clear the secret and session token from form state after every attempt (success or failure).
      // This does not affect credentials already sent to the backend.
      setSecretAccessKey("");
      setSessionToken("");
      setLoading(false);
    }
  }

  async function connectGCP() {
    setLoading(true);
    setMessage("");
    setCostError("");
    setCosts(null);
    setScan(null);
    setAccountId("");
    setResultsProvider("GCP");
    try {
      let serviceAccountKey: Record<string, unknown> | null = null;
      const rawKey = gcpServiceAccountKey.trim();
      if (rawKey) {
        try {
          const parsed: unknown = JSON.parse(rawKey);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
              (parsed as Record<string, unknown>).type !== "service_account") {
            throw new Error("Expected a Google Cloud service-account JSON object.");
          }
          serviceAccountKey = parsed as Record<string, unknown>;
        } catch {
          throw new Error("Invalid Service Account JSON. Paste the complete, unmodified JSON key file, including its braces and quoted property names.");
        }
      }
      const payload = { project_id: gcpProjectId.trim(), billing_export_table: gcpBillingTable.trim() || null, service_account_key: serviceAccountKey };
      const connectResponse = await fetch(`${API}/cloud/gcp/connect`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const connectData = await readJson(connectResponse);
      if (!connectResponse.ok || !connectData) throw new Error(apiErrorMessage(connectData?.detail, "GCP connection failed"));
      setMessage(`Connected successfully. GCP Project: ${String(connectData.project_id ?? "")}`);
      const [costResponse, scanResponse] = await Promise.all([
        fetch(`${API}/cloud/gcp/costs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
        fetch(`${API}/cloud/gcp/recommendations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
      ]);
      const costData = await readJson(costResponse);
      const scanData = await readJson(scanResponse);
      if (costResponse.ok && costData) setCosts(costData as unknown as CostData);
      else setCostError(apiErrorMessage(costData?.detail, "Could not load GCP billing data."));
      if (scanResponse.ok && scanData) setScan(scanData as unknown as ScanData);
      else setCostError((old) => [old, apiErrorMessage(scanData?.detail, "Could not scan GCP resources.")].filter(Boolean).join(" "));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "GCP connection failed");
    } finally {
      setGcpServiceAccountKey("");
      setLoading(false);
    }
  }

  return {
    provider, loading,
    accessKeyId, setAccessKeyId, secretAccessKey, setSecretAccessKey, sessionToken, setSessionToken, region, setRegion,
    gcpProjectId, setGcpProjectId, gcpBillingTable, setGcpBillingTable, gcpServiceAccountKey, setGcpServiceAccountKey,
    message, accountId, costs, scan, costError,
    selectProvider, connectAWS, connectGCP,
  };
}
