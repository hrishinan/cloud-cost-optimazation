"""Tests for the GCP endpoints: billing table validation, no server-default credentials, error mapping.

Everything is mocked: the BigQuery and Compute clients, the service account credential builder, the
token refresh and google.auth.default. All keys, tables and messages are fabricated.
Run from backend/: `python -m pytest`.
"""
import logging
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from google.api_core import exceptions as gex
from google.auth import exceptions as auth_exceptions

from app.main import app
from app.services import gcp

client = TestClient(app)

PROJECT = "my-project"
TABLE = "my-project.billing_ds.gcp_billing_export_v1_0123_ABCD"
SENT_KEY = "SENTINELPRIVATEKEYBODY0123456789"
SENT_EMAIL = "sentinel-account@sentinel-project.iam.gserviceaccount.com"
SENT_MSG = "GOOGLEMESSAGE-SENTINEL-8842"


def valid_key(**overrides):
    return {"type": "service_account", "project_id": PROJECT, "private_key": SENT_KEY, "client_email": SENT_EMAIL,
            "token_uri": "https://oauth2.googleapis.com/token", **overrides}


def payload(**overrides):
    body = {"project_id": PROJECT, "billing_export_table": TABLE, "service_account_key": valid_key()}
    body.update(overrides)
    return {key: value for key, value in body.items() if value is not ...}


class FakeJob:
    def __init__(self, statement_type="SELECT", rows=()):
        self.statement_type, self.rows = statement_type, list(rows)

    def result(self):
        return self.rows


class FakeBigQuery:
    def __init__(self, env):
        self.env = env
        self.calls = []  # (sql, job_config)

    def query(self, sql, job_config=None):
        self.calls.append((sql, job_config))
        if self.env.query_error:
            raise self.env.query_error
        if job_config.dry_run:
            return FakeJob(self.env.dry_statement_type)
        rows = self.env.day_rows if "FORMAT_DATE" in sql else self.env.service_rows
        return FakeJob("SELECT", rows)


class Env:
    def __init__(self):
        self.bigquery_clients = 0
        self.instances_clients = 0
        self.credentials_built = 0
        self.bq = FakeBigQuery(self)
        self.query_error = None
        self.refresh_error = None
        self.dry_statement_type = "SELECT"
        self.service_rows = [SimpleNamespace(service="Compute Engine", currency="USD", amount=7.5),
                             SimpleNamespace(service="BigQuery", currency="USD", amount=2.5)]
        self.day_rows = [SimpleNamespace(day="2026-01-01", amount=4.0), SimpleNamespace(day="2026-01-02", amount=6.0)]
        self.instances = None  # callable returning the aggregated_list iterable, or raising

    def credentials(self, info, scopes=None):
        self.credentials_built += 1
        return SimpleNamespace(info=info)

    def refresh(self, credentials):
        if self.refresh_error:
            raise self.refresh_error

    def new_bigquery_client(self, project_id, credentials):
        self.bigquery_clients += 1
        return self.bq

    def new_instances_client(self, credentials):
        self.instances_clients += 1
        env = self

        class Instances:
            def aggregated_list(self, project, filter):
                return env.instances() if env.instances else iter(())

        return Instances()


@pytest.fixture(autouse=True)
def env(monkeypatch):
    environment = Env()
    default = Mock(side_effect=AssertionError("google.auth.default must never be called"))
    monkeypatch.setattr("google.auth.default", default)
    monkeypatch.setattr(gcp.service_account.Credentials, "from_service_account_info", environment.credentials)
    monkeypatch.setattr(gcp, "refresh_credentials", environment.refresh)
    monkeypatch.setattr(gcp, "new_bigquery_client", environment.new_bigquery_client)
    monkeypatch.setattr(gcp, "new_instances_client", environment.new_instances_client)
    monkeypatch.delenv("GCP_MAX_BYTES_BILLED", raising=False)
    yield environment
    assert default.call_count == 0, "google.auth.default was called"


def post(path, body):
    return client.post(f"/api/cloud/gcp/{path}", json=body)


def assert_generic_422(response, forbidden=()):
    assert response.status_code == 422
    for value in forbidden:
        assert value not in response.text
    for entry in response.json()["detail"]:
        assert set(entry) == {"loc", "msg", "type"}


# ---------------------------------------------------------------------------
# Fix 1: billing table validation
# ---------------------------------------------------------------------------

INJECTIONS = [
    "my-project.ds.tbl`; DROP TABLE x.y.z --",     # backtick and ;
    "my-project.ds.t`bl",                          # backtick
    "my-project.ds.tbl;",                          # ;
    "my-project.ds.tbl --",                        # -- and whitespace
    "my-project.ds.tbl--comment",                  # --
    "my-project.ds.t bl",                          # whitespace inside
    " my-project.ds.tbl",                          # leading whitespace
    "my-project.ds.tbl\n",                         # trailing newline
    "my-project.ds",                               # 2 parts
    "my-project.ds.tbl.extra",                     # 4 parts
    "My-Project.ds.tbl",                           # uppercase project
    "short.ds.tbl",                                # project too short
    "my-project..tbl",                             # empty dataset
    ".ds.tbl",                                     # empty project
    "my-project.ds.",                              # empty table
    "my-project.d-s.tbl",                          # hyphen in dataset
    "my-project.ds.tbl) UNION SELECT 1",           # SQL fragment
]


@pytest.mark.parametrize("path", ["costs", "connect", "recommendations"])
@pytest.mark.parametrize("table", INJECTIONS)
def test_invalid_table_ids_are_rejected_with_422_before_any_client_exists(env, path, table):
    response = post(path, payload(billing_export_table=table))
    assert_generic_422(response, forbidden=[table.strip(), SENT_KEY, SENT_EMAIL])
    assert any(entry["loc"][-1] == "billing_export_table" for entry in response.json()["detail"])
    assert env.bigquery_clients == 0 and env.instances_clients == 0 and env.credentials_built == 0
    assert env.bq.calls == []


def test_table_parts_are_validated_individually():
    assert gcp.parse_billing_table(TABLE) == ("my-project", "billing_ds", "gcp_billing_export_v1_0123_ABCD")
    assert gcp.parse_billing_table("abcdef.D_1.T_2") == ("abcdef", "D_1", "T_2")
    for bad in ("a" * 31 + ".d.t", "abcde.d.t", "abcdef-.d.t", "1bcdef.d.t", "abcdef." + "d" * 1025 + ".t"):
        with pytest.raises(ValueError):
            gcp.parse_billing_table(bad)


def test_valid_table_runs_a_dry_run_then_the_real_query_with_parameters_and_a_byte_cap(env):
    before = datetime.now(timezone.utc).date()
    response = post("costs", payload())
    after = datetime.now(timezone.utc).date()
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 10.0 and body["currency"] == "USD"
    assert [item["service"] for item in body["services"]] == ["Compute Engine", "BigQuery"]
    assert [item["date"] for item in body["daily"]] == ["2026-01-01", "2026-01-02"]

    calls = env.bq.calls
    assert [bool(config.dry_run) for _, config in calls] == [True, False, True, False]  # dry, real, dry, real
    for sql, config in calls:
        assert "`" + TABLE + "`" in sql
        assert "@start_date" in sql and "@end_date" in sql
        assert not re.search(r"\d{4}-\d{2}-\d{2}", sql), "dates must be query parameters, not text in the SQL"
        assert {p.name: p.type_ for p in config.query_parameters} == {"start_date": "DATE", "end_date": "DATE"}
        values = {p.name: p.value for p in config.query_parameters}
        assert values["start_date"].day == 1
        assert values["end_date"] in (before + timedelta(days=1), after + timedelta(days=1))
    for _, config in calls:
        if config.dry_run:
            assert config.use_query_cache is False and config.maximum_bytes_billed is None
        else:
            assert config.maximum_bytes_billed == 10 * 1024**3
    assert body["period"]["start"] == values["start_date"].isoformat()


def test_bytes_billed_cap_comes_from_the_environment(env, monkeypatch):
    monkeypatch.setenv("GCP_MAX_BYTES_BILLED", "123456789")
    post("costs", payload())
    assert [config.maximum_bytes_billed for _, config in env.bq.calls if not config.dry_run] == [123456789, 123456789]
    for bad in ("", "abc", "0", "-5"):
        monkeypatch.setenv("GCP_MAX_BYTES_BILLED", bad)
        assert gcp.max_bytes_billed() == 10 * 1024**3


@pytest.mark.parametrize("statement_type", ["DROP_TABLE", "DELETE", "SCRIPT", "CREATE_SCHEMA", None])
def test_a_dry_run_that_is_not_a_select_is_rejected_and_the_real_query_never_runs(env, statement_type):
    env.dry_statement_type = statement_type
    response = post("costs", payload())
    assert response.status_code == 400 and response.json()["code"] == "bad_request"
    assert len(env.bq.calls) == 1 and env.bq.calls[0][1].dry_run is True  # no real query was sent


def test_costs_without_a_billing_table_is_a_fixed_400(env):
    response = post("costs", payload(billing_export_table=None))
    assert response.status_code == 400 and response.json()["code"] == "billing_table_required"
    assert env.bigquery_clients == 0


# ---------------------------------------------------------------------------
# Fix 2: no server-default credentials
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("path", ["connect", "costs", "recommendations"])
@pytest.mark.parametrize("key", [..., None, "", "   ", {}])
def test_a_missing_or_empty_service_account_key_is_422_and_default_credentials_are_never_used(env, path, key):
    response = post(path, payload(service_account_key=key))
    assert_generic_422(response)
    assert any("service_account_key" in entry["loc"] for entry in response.json()["detail"])
    assert env.credentials_built == 0 and env.bigquery_clients == 0 and env.instances_clients == 0
    # The autouse fixture also asserts google.auth.default was never called.


def test_no_code_path_references_the_default_credential_lookup():
    app_dir = Path(gcp.__file__).resolve().parents[1]
    offenders = [str(path.relative_to(app_dir)) for path in app_dir.rglob("*.py")
                 if re.search(r"auth\.default\(|import default\b|application_default", path.read_text())]
    assert offenders == []


def test_connect_reports_the_service_account_method_and_mentions_no_server_credentials(env):
    response = post("connect", payload())
    assert response.status_code == 200
    body = response.json()
    assert body["auth_method"] == "Service account JSON key" and body["billing_export_configured"] is True
    text = response.text.lower()
    assert "application default" not in text and "adc" not in text and "attached service account" not in text


# ---------------------------------------------------------------------------
# Fix 3: error mapping and invalid keys
# ---------------------------------------------------------------------------

MAPPING = [
    (gex.Unauthenticated, 401, "auth_failed"),
    (gex.Forbidden, 403, "permission_denied"),
    (gex.PermissionDenied, 403, "permission_denied"),
    (gex.NotFound, 404, "not_found"),
    (gex.BadRequest, 400, "bad_request"),
    (gex.InvalidArgument, 400, "bad_request"),
    (gex.ServiceUnavailable, 502, "upstream_error"),
    (gex.TooManyRequests, 502, "upstream_error"),
    (gex.InternalServerError, 502, "upstream_error"),
    (RuntimeError, 502, "upstream_error"),
]


def trigger(env, path, exception):
    if path == "costs":
        env.query_error = exception
    elif path == "recommendations":
        def boom():
            raise exception
        env.instances = boom
    else:
        env.refresh_error = exception
    return post(path, payload())


@pytest.mark.parametrize("path", ["connect", "costs", "recommendations"])
@pytest.mark.parametrize("exception_class, status, code", MAPPING)
def test_google_exceptions_map_to_a_status_and_code_with_fixed_text(env, caplog, path, exception_class, status, code):
    caplog.set_level(logging.DEBUG)
    response = trigger(env, path, exception_class(SENT_MSG))
    assert response.status_code == status
    assert response.json() == {"detail": gcp.ERRORS[code][1], "code": code}
    assert SENT_MSG not in response.text and SENT_MSG not in caplog.text
    assert f"route=gcp/{path}" in caplog.text and f"exception_class={exception_class.__name__}" in caplog.text


def test_a_failed_token_refresh_is_auth_failed_and_a_transport_error_is_upstream(env):
    response = trigger(env, "connect", auth_exceptions.RefreshError(SENT_MSG))
    assert (response.status_code, response.json()["code"]) == (401, "auth_failed")
    env.refresh_error = auth_exceptions.TransportError(SENT_MSG)
    response = post("connect", payload())
    assert (response.status_code, response.json()["code"]) == (502, "upstream_error")
    assert SENT_MSG not in response.text


INVALID_KEYS = [
    "this is not json",
    '{"type": "service_account", "private_key": "x"',            # truncated JSON
    valid_key(private_key=""),
    {k: v for k, v in valid_key().items() if k != "private_key"},
    {k: v for k, v in valid_key().items() if k != "client_email"},
    valid_key(type="authorized_user"),
    {"type": "service_account"},
    "[1, 2, 3]",
]


@pytest.mark.parametrize("path", ["connect", "costs", "recommendations"])
@pytest.mark.parametrize("key", INVALID_KEYS)
def test_an_invalid_key_is_422_with_a_fixed_message_and_nothing_from_the_key(env, path, key):
    response = post(path, payload(service_account_key=key))
    assert response.status_code == 422
    assert response.json() == {"detail": gcp.ERRORS["invalid_key_file"][1], "code": "invalid_key_file"}
    assert SENT_KEY not in response.text and SENT_EMAIL not in response.text
    assert env.bigquery_clients == 0 and env.instances_clients == 0


@pytest.mark.parametrize("key", [["not", "an", "object"], 12345, True])
def test_a_key_of_the_wrong_json_type_is_the_generic_422(env, key):
    response = post("costs", payload(service_account_key=key))
    assert_generic_422(response)
    assert env.credentials_built == 0 and env.bigquery_clients == 0


def test_a_key_the_google_library_rejects_is_422_without_its_message(env, monkeypatch):
    def reject(info, scopes=None):
        raise ValueError(f"Could not deserialize key data {SENT_KEY} {SENT_MSG}")

    monkeypatch.setattr(gcp.service_account.Credentials, "from_service_account_info", reject)
    response = post("costs", payload())
    assert response.status_code == 422 and response.json()["code"] == "invalid_key_file"
    assert SENT_KEY not in response.text and SENT_MSG not in response.text


def test_sentinels_never_appear_in_any_response_or_log(env, caplog):
    caplog.set_level(logging.DEBUG)
    bodies = []
    for exception in (gex.Forbidden(f"{SENT_MSG} {SENT_KEY} {SENT_EMAIL}"), gex.NotFound(SENT_MSG), RuntimeError(f"{SENT_MSG} {SENT_KEY}")):
        for path in ("connect", "costs", "recommendations"):
            env.query_error = env.refresh_error = None
            env.instances = None
            bodies.append(trigger(env, path, exception).text)
    bodies.append(post("costs", payload(billing_export_table=f"{SENT_MSG}`;--")).text)       # bad table
    bodies.append(post("costs", payload(service_account_key={**valid_key(), "private_key": ""})).text)  # bad key
    bodies.append(post("costs", payload(service_account_key=...)).text)                         # missing key
    for text in bodies:
        for sentinel in (SENT_MSG, SENT_KEY, SENT_EMAIL):
            assert sentinel not in text
    for sentinel in (SENT_MSG, SENT_KEY, SENT_EMAIL):
        assert sentinel not in caplog.text
    for record in caplog.records:
        assert record.exc_info is None


def test_recommendations_still_lists_running_vms(env):
    zone = SimpleNamespace(name="zones/us-central1-a", instances=[SimpleNamespace(name="vm-1", machine_type="zones/us-central1-a/machineTypes/e2-small")])
    empty = SimpleNamespace(name="zones/us-east1-b", instances=[])
    env.instances = lambda: iter([zone, empty])
    response = post("recommendations", payload())
    assert response.status_code == 200
    body = response.json()
    assert body["findings"][0]["id"] == "vm-1" and "e2-small" in body["findings"][0]["detail"]
    assert body["scan_status"][0]["zones"] == 1
