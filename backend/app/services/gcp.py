"""GCP integration: connect, billing-export costs and a Compute Engine inventory. Read-only.

Rules this module follows:
* Every request carries its own service account key. There is no server-default credential path:
  the server's own identity is never looked up or used.
* The billing export table is validated as three dot-separated parts and the SQL is built only from
  those validated parts. Dates are query parameters. Each query is dry-run first, must be a SELECT,
  and the real query has a bytes-billed cap.
* Errors are mapped to a status and `code` with a fixed message. The Google exception message, the
  submitted values and any part of the key are never returned or logged. Logs carry only the route,
  the exception class name and the code.
"""
from __future__ import annotations

import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi.responses import JSONResponse
from google.api_core import exceptions as api_exceptions
from google.auth import exceptions as auth_exceptions
from google.oauth2 import service_account
from pydantic import BaseModel, Field, field_validator

logger = logging.getLogger(__name__)

SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]
DEFAULT_MAX_BYTES_BILLED = 10 * 1024**3  # 10 GiB

# Billing export table: project.dataset.table, each part checked on its own (whole-string match).
_PROJECT_PART = re.compile(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", re.ASCII)
_NAME_PART = re.compile(r"[A-Za-z0-9_]{1,1024}", re.ASCII)


def parse_billing_table(value: str) -> tuple[str, str, str]:
    """Return (project, dataset, table), or raise ValueError. The message never contains the input."""
    parts = value.split(".")
    if (
        len(parts) != 3
        or _PROJECT_PART.fullmatch(parts[0]) is None
        or _NAME_PART.fullmatch(parts[1]) is None
        or _NAME_PART.fullmatch(parts[2]) is None
    ):
        raise ValueError("invalid billing export table")
    return parts[0], parts[1], parts[2]


class GCPConnectionRequest(BaseModel):
    project_id: str = Field(min_length=3)
    # Optional. When given it must be a valid project.dataset.table. The app's 422 handler returns
    # only the field name and a generic message, never the value.
    billing_export_table: str | None = None
    # Required on every GCP endpoint: a parsed JSON object or the raw JSON text.
    service_account_key: dict | str

    @field_validator("billing_export_table")
    @classmethod
    def check_table(cls, value):
        if value is not None:
            parse_billing_table(value)
        return value

    @field_validator("service_account_key")
    @classmethod
    def check_key_present(cls, value):
        if not value or (isinstance(value, str) and not value.strip()):
            raise ValueError("a service account key is required")
        return value

    @property
    def billing_table_parts(self) -> tuple[str, str, str] | None:
        return parse_billing_table(self.billing_export_table) if self.billing_export_table else None


# ---------------------------------------------------------------------------
# Errors: a status and code per kind, with our own fixed text
# ---------------------------------------------------------------------------

ERRORS: dict[str, tuple[int, str]] = {
    "auth_failed": (401, "GCP could not authenticate this service account key. Check that the key is valid and has not been deleted or disabled."),
    "permission_denied": (403, "The service account does not have permission for this request. Check the roles granted to it in the project."),
    "not_found": (404, "A project, dataset or table was not found. Check the project ID and the billing export table."),
    "bad_request": (400, "GCP rejected the request. Check the project ID and the billing export table."),
    "upstream_error": (502, "Google Cloud returned an error. Try again later."),
    "invalid_key_file": (422, "The service account key is not valid. Paste the complete, unmodified JSON key file."),
    "billing_table_required": (400, "Actual GCP costs need a Cloud Billing export table in BigQuery. Enter it as project.dataset.table."),
}


class GcpError(Exception):
    """A failed GCP request with a fixed status, code and message. Its text is only the code."""

    def __init__(self, code: str):
        self.code = code if code in ERRORS else "upstream_error"
        self.status, self.message = ERRORS[self.code]
        super().__init__(self.code)


def error_response(error: GcpError) -> JSONResponse:
    return JSONResponse(status_code=error.status, content={"detail": error.message, "code": error.code})


def translate(route: str, exc: BaseException) -> GcpError:
    """Map any exception to a GcpError. Logs the route and the exception class name only."""
    if isinstance(exc, (api_exceptions.Unauthenticated, auth_exceptions.RefreshError)):
        code = "auth_failed"
    elif isinstance(exc, api_exceptions.Forbidden):  # PermissionDenied is a Forbidden
        code = "permission_denied"
    elif isinstance(exc, api_exceptions.NotFound):
        code = "not_found"
    elif isinstance(exc, api_exceptions.BadRequest):  # InvalidArgument is a BadRequest
        code = "bad_request"
    else:
        code = "upstream_error"
    logger.warning("GCP request failed: route=%s exception_class=%s code=%s", route, type(exc).__name__, code)
    return GcpError(code)


def _guarded(route: str, call):
    try:
        return call()
    except GcpError:
        raise
    except Exception as exc:  # every other failure becomes a fixed, mapped error
        raise translate(route, exc) from None


# ---------------------------------------------------------------------------
# Credentials and clients
# ---------------------------------------------------------------------------

def _non_empty_text(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def build_credentials(key: dict | str):
    """Credentials from the service account key in the request. Raises GcpError('invalid_key_file')
    for bad JSON or structure. Nothing from the key appears in the error."""
    info: Any = key
    if isinstance(key, str):
        try:
            info = json.loads(key)
        except ValueError:
            raise GcpError("invalid_key_file") from None
    if (
        not isinstance(info, dict)
        or info.get("type") != "service_account"
        or not _non_empty_text(info.get("private_key"))
        or not _non_empty_text(info.get("client_email"))
    ):
        raise GcpError("invalid_key_file")
    try:
        return service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
    except (ValueError, KeyError, TypeError, auth_exceptions.GoogleAuthError):
        raise GcpError("invalid_key_file") from None


# The Google client libraries are imported on first use (importing them takes seconds), and these
# factories are the only places that construct clients.

def refresh_credentials(credentials) -> None:
    from google.auth.transport.requests import Request

    credentials.refresh(Request())


def new_bigquery_client(project_id: str, credentials):
    from google.cloud import bigquery

    return bigquery.Client(project=project_id, credentials=credentials)


def new_instances_client(credentials):
    from google.cloud import compute_v1

    return compute_v1.InstancesClient(credentials=credentials)


# ---------------------------------------------------------------------------
# Operations
# ---------------------------------------------------------------------------

def connect(key: dict | str, project_id: str, billing_table_configured: bool) -> dict:
    def call():
        refresh_credentials(build_credentials(key))
        return {
            "connected": True,
            "provider": "GCP",
            "project_id": project_id,
            "auth_method": "Service account JSON key",
            "billing_export_configured": billing_table_configured,
            "note": "Authentication succeeded. What the service account may read is checked by the scan itself.",
        }

    return _guarded("gcp/connect", call)


def max_bytes_billed() -> int:
    try:
        value = int(os.getenv("GCP_MAX_BYTES_BILLED", ""))
    except ValueError:
        return DEFAULT_MAX_BYTES_BILLED
    return value if value >= 1 else DEFAULT_MAX_BYTES_BILLED


def _run_select(client, bigquery, sql: str, params: list, limit: int) -> list:
    """Dry run first (no cache). Anything that is not a SELECT is rejected before the real query,
    which runs with a bytes-billed cap."""
    dry = client.query(sql, job_config=bigquery.QueryJobConfig(dry_run=True, use_query_cache=False, query_parameters=params))
    if dry.statement_type != "SELECT":
        raise GcpError("bad_request")
    job = client.query(sql, job_config=bigquery.QueryJobConfig(query_parameters=params, maximum_bytes_billed=limit))
    return list(job.result())


def costs(key: dict | str, project_id: str, table: tuple[str, str, str] | None) -> dict:
    if table is None:
        raise GcpError("billing_table_required")

    def call():
        from google.cloud import bigquery

        client = new_bigquery_client(project_id, build_credentials(key))
        # The table name cannot be a query parameter. It is built only from the three validated
        # parts: letters, digits, "_" and "-" cannot close the backticks or start a new statement.
        reference = "`" + ".".join(table) + "`"
        today = datetime.now(timezone.utc).date()
        start, end = today.replace(day=1), today + timedelta(days=1)  # end is exclusive
        params = [
            bigquery.ScalarQueryParameter("start_date", "DATE", start),
            bigquery.ScalarQueryParameter("end_date", "DATE", end),
        ]
        limit = max_bytes_billed()
        credit_sum = "cost + IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c), 0)"
        window = "DATE(usage_start_time) >= @start_date AND DATE(usage_start_time) < @end_date"

        by_service = f"""
        SELECT service.description AS service, currency, ROUND(SUM({credit_sum}), 2) AS amount
        FROM {reference}
        WHERE {window}
        GROUP BY service, currency
        ORDER BY amount DESC
        """
        by_day = f"""
        SELECT FORMAT_DATE('%Y-%m-%d', DATE(usage_start_time)) AS day, ROUND(SUM({credit_sum}), 2) AS amount
        FROM {reference}
        WHERE {window}
        GROUP BY day ORDER BY day
        """
        services = [
            {"service": row.service or "Unknown", "amount": float(row.amount or 0), "currency": row.currency or "USD"}
            for row in _run_select(client, bigquery, by_service, params, limit)
        ]
        daily = [
            {"date": row.day, "amount": float(row.amount or 0)}
            for row in _run_select(client, bigquery, by_day, params, limit)
        ]
        return {
            "period": {"start": start.isoformat(), "end_exclusive": end.isoformat()},
            "total": round(sum(item["amount"] for item in services), 2),
            "currency": services[0]["currency"] if services else "USD",
            "services": services,
            "daily": daily,
            "source": "Google Cloud Billing export (BigQuery)",
            "note": "Billing export can be delayed. Costs include exported credits and are not live metering.",
        }

    return _guarded("gcp/costs", call)


def recommendations(key: dict | str, project_id: str) -> dict:
    def call():
        client = new_instances_client(build_credentials(key))
        findings = []
        zones_scanned = 0
        for zone in client.aggregated_list(project=project_id, filter="status = RUNNING"):
            instances = getattr(zone, "instances", None)
            if not instances:
                continue
            zones_scanned += 1
            for instance in instances:
                machine_type = instance.machine_type.rsplit("/", 1)[-1] if instance.machine_type else "unknown"
                findings.append({
                    "id": instance.name,
                    "service": "Compute Engine",
                    "title": "Review VM utilization and machine type",
                    "detail": f"Running VM in {zone.name}, machine type {machine_type}.",
                    "action": "Review Cloud Monitoring CPU, memory (if agent installed), network, and workload schedule before rightsizing or stopping.",
                    "risk": "medium",
                    "estimated_monthly_saving": None,
                })
        return {
            "findings": findings,
            "scan_status": [{"service": "Compute Engine inventory", "status": "scanned", "zones": zones_scanned}],
            "supported_checks": ["Running Compute Engine VM inventory"],
            "note": "This is an initial inventory review, not a full GCP optimization scan. Savings are not estimated until utilization and pricing are analyzed.",
        }

    return _guarded("gcp/recommendations", call)
