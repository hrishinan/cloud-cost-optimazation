"""Credential errors on POST /api/cloud/aws/connect, and proof that no raw AWS error message reaches a
response from the older AWS endpoints.

All credentials and messages are fabricated. No AWS calls are made: the session factory is replaced.
Run from backend/: `python -m pytest`.
"""
import logging

import pytest
from botocore.exceptions import ClientError, EndpointConnectionError
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

KEY_ID = "AKIADUMMYACCESSKEY1"
SECRET = "SENTINELSECRETVALUE0123456789"
TOKEN = "SENTINELSESSIONTOKEN0123456789"
RAW = "RAWAWSMESSAGE-MARKER-9031"
PAYLOAD = {"access_key_id": KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN, "region": "ap-south-1"}

EXPIRED = "These temporary credentials have expired. Get a fresh access key, secret and session token and try again."
INVALID_KEY = "AWS does not recognise this access key ID. Check that it was copied correctly and is still active."
BAD_SECRET = "The secret access key does not match the access key ID."
CONNECT_GENERIC = "Unable to authenticate with AWS. Verify the credentials and region."


def aws_error(code, operation="Op"):
    return ClientError({"Error": {"Code": code, "Message": f"{RAW} {SECRET} {TOKEN} {KEY_ID}"}}, operation)


class FakeSession:
    def __init__(self, **clients):
        self.clients = clients

    def client(self, name, **kwargs):
        return self.clients[name]


class FakeSts:
    def __init__(self, error):
        self.error = error

    def get_caller_identity(self):
        raise self.error


@pytest.mark.parametrize("aws_code, code, message", [
    ("ExpiredToken", "expired", EXPIRED),
    ("ExpiredTokenException", "expired", EXPIRED),
    ("RequestExpired", "expired", EXPIRED),
    ("InvalidClientTokenId", "invalid_key", INVALID_KEY),
    ("SignatureDoesNotMatch", "bad_secret", BAD_SECRET),
    ("AccessDenied", "auth_failed", CONNECT_GENERIC),
    ("Throttling", "auth_failed", CONNECT_GENERIC),
    ("SomethingElseEntirely", "auth_failed", CONNECT_GENERIC),
])
def test_connect_maps_each_aws_error_code(monkeypatch, caplog, aws_code, code, message):
    caplog.set_level(logging.DEBUG)
    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession(sts=FakeSts(aws_error(aws_code))))
    response = client.post("/api/cloud/aws/connect", json=PAYLOAD)
    assert response.status_code == 401
    assert response.json() == {"detail": message, "code": code}
    for forbidden in (RAW, SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text
        assert forbidden not in caplog.text


def test_connect_non_aws_failure_is_auth_failed(monkeypatch):
    error = EndpointConnectionError(endpoint_url=f"https://{RAW}.example.invalid/")
    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession(sts=FakeSts(error)))
    response = client.post("/api/cloud/aws/connect", json=PAYLOAD)
    assert response.status_code == 401
    assert response.json() == {"detail": CONNECT_GENERIC, "code": "auth_failed"}
    assert RAW not in response.text


# ---------------------------------------------------------------------------
# No raw AWS message in any response: the older endpoints
# ---------------------------------------------------------------------------

class FakePaginator:
    def __init__(self, error=None):
        self.error = error

    def paginate(self, **kwargs):
        if self.error:
            raise self.error
        return iter([])


class FakeService:
    def __init__(self, error=None, ce_error=None):
        self.error, self.ce_error = error, ce_error

    def get_paginator(self, name):
        return FakePaginator(self.error)

    def describe_addresses(self):
        return {"Addresses": []}

    def get_cost_and_usage(self, **kwargs):
        raise self.ce_error


def test_recommendations_status_message_is_only_the_error_code(monkeypatch):
    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession(
        ec2=FakeService(aws_error("UnauthorizedOperation")), rds=FakeService(aws_error("AccessDenied")), cloudwatch=FakeService(),
    ))
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    assert response.status_code == 200
    statuses = {item["service"]: item for item in response.json()["scan_status"]}
    assert statuses["EC2 and EBS inventory"]["message"] == "UnauthorizedOperation"
    assert statuses["RDS inventory"]["message"] == "AccessDenied"
    for forbidden in (RAW, SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text


def test_recommendations_odd_error_code_is_not_passed_through(monkeypatch):
    odd = "this code is really a message with spaces " + RAW
    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession(
        ec2=FakeService(aws_error(odd)), rds=FakeService(), cloudwatch=FakeService(),
    ))
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    statuses = {item["service"]: item for item in response.json()["scan_status"]}
    assert statuses["EC2 and EBS inventory"]["message"] == "UnknownError"
    assert RAW not in response.text


@pytest.mark.parametrize("aws_code, status", [("AccessDenied", 403), ("UnauthorizedOperation", 403), ("Throttling", 400)])
def test_costs_errors_use_fixed_text_only(monkeypatch, aws_code, status):
    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession(ce=FakeService(ce_error=aws_error(aws_code))))
    response = client.post("/api/cloud/aws/costs", json=PAYLOAD)
    assert response.status_code == status
    for forbidden in (RAW, SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text
