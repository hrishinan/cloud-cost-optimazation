"""Regression tests: validation errors must never echo submitted credentials.

Run from the backend/ directory: `python -m pytest`.
Requires pytest and httpx (needed by fastapi.testclient) in addition to requirements.txt.
All credentials below are dummy values. No cloud calls are made: the valid-request test
replaces the boto3 session factory with a fake.
"""
import json

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

DUMMY_ACCESS_KEY_ID = "AKIADUMMYACCESSKEY1"
DUMMY_SHORT_SECRET = "DUMMYSECRET123"  # 14 chars, below the 16-char minimum
DUMMY_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----DUMMYPRIVATEKEYMATERIAL-----END PRIVATE KEY-----"


def assert_safe_422(response, forbidden):
    assert response.status_code == 422
    for value in forbidden:
        assert value not in response.text
    body = response.json()
    assert isinstance(body["detail"], list) and body["detail"]
    for entry in body["detail"]:
        assert set(entry) == {"loc", "msg", "type"}  # no "input", no "ctx"
        assert isinstance(entry["loc"], list)
        assert isinstance(entry["msg"], str)
    return body["detail"]


def test_aws_short_secret_is_not_echoed():
    response = client.post(
        "/api/cloud/aws/connect",
        json={"access_key_id": DUMMY_ACCESS_KEY_ID, "secret_access_key": DUMMY_SHORT_SECRET, "region": "ap-south-1"},
    )
    detail = assert_safe_422(response, [DUMMY_SHORT_SECRET, DUMMY_ACCESS_KEY_ID])
    assert any(entry["loc"][-1] == "secret_access_key" for entry in detail)
    # frontend apiErrorMessage() relies on the last loc element being a field name string
    assert all(isinstance(entry["loc"][-1], str) for entry in detail)


def test_aws_missing_secret_does_not_echo_whole_body():
    response = client.post("/api/cloud/aws/connect", json={"access_key_id": DUMMY_ACCESS_KEY_ID})
    detail = assert_safe_422(response, [DUMMY_ACCESS_KEY_ID])
    assert any(entry["loc"][-1] == "secret_access_key" and entry["type"] == "missing" for entry in detail)


def test_gcp_missing_project_id_does_not_echo_private_key():
    key = {"type": "service_account", "private_key": DUMMY_PRIVATE_KEY, "client_email": "dummy@example.invalid"}
    response = client.post("/api/cloud/gcp/connect", json={"service_account_key": key})
    detail = assert_safe_422(response, ["DUMMYPRIVATEKEYMATERIAL", "BEGIN PRIVATE KEY", "dummy@example.invalid"])
    assert any(entry["loc"][-1] == "project_id" for entry in detail)


def test_malformed_json_body_is_not_echoed():
    raw = '{"secret_access_key": "' + DUMMY_SHORT_SECRET  # truncated, invalid JSON
    response = client.post("/api/cloud/aws/connect", content=raw, headers={"Content-Type": "application/json"})
    assert_safe_422(response, [DUMMY_SHORT_SECRET])


def test_valid_request_behaviour_unchanged(monkeypatch):
    class FakeSts:
        def get_caller_identity(self):
            return {"Account": "123456789012", "Arn": "arn:aws:iam::123456789012:user/dummy"}

    class FakeSession:
        def client(self, name, **kwargs):
            assert name == "sts"
            return FakeSts()

    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession())
    payload = {"access_key_id": DUMMY_ACCESS_KEY_ID, "secret_access_key": "DUMMYSECRETDUMMYSECRET", "region": "ap-south-1"}
    response = client.post("/api/cloud/aws/connect", json=payload)
    assert response.status_code == 200
    assert response.json() == {
        "connected": True,
        "provider": "AWS",
        "account_id": "123456789012",
        "arn": "arn:aws:iam::123456789012:user/dummy",
        "region": "ap-south-1",
    }
    assert "DUMMYSECRETDUMMYSECRET" not in response.text


def test_other_endpoints_unchanged():
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/").json()["name"] == "cloud-cost-optimization-api"
    demo = client.get("/api/recommendations").json()
    assert demo["demo"] is True and demo["items"]
    json.dumps(demo)  # serialisable
