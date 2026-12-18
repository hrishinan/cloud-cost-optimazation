// API base URL and response helpers. Moved unchanged from app/page.tsx (Stage 1 extraction).

export const API = `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8417"}/api`;

// Field names from FastAPI validation errors (loc) mapped to user-facing labels.
// Only these known labels are ever displayed; submitted values ("input") are never read.
export const FIELD_LABELS: Record<string, string> = {
  access_key_id: "Access Key ID",
  secret_access_key: "Secret Access Key",
  session_token: "Session Token",
  region: "Region",
  regions: "Regions",
  project_id: "Project ID",
  billing_export_table: "Billing export table",
  service_account_key: "Service account key",
};

// `detail` from the backend can be a string (HTTPException), an array (FastAPI 422 validation
// errors) or anything else. Always returns a short, safe string for rendering.
export function apiErrorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") {
    const text = detail.trim();
    return text ? text.slice(0, 300) : fallback;
  }
  if (Array.isArray(detail)) {
    const labels: string[] = [];
    for (const entry of detail) {
      const loc = (entry as { loc?: unknown } | null)?.loc;
      const field = Array.isArray(loc) ? loc[loc.length - 1] : undefined;
      const label = typeof field === "string" ? FIELD_LABELS[field] : undefined;
      if (label && !labels.includes(label)) labels.push(label);
    }
    return labels.length
      ? `Please check these fields and try again: ${labels.join(", ")}.`
      : "Some of the entered values are invalid. Please check them and try again.";
  }
  return fallback;
}

// Parses a JSON response body without throwing (e.g. HTML error pages from a proxy).
export async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
