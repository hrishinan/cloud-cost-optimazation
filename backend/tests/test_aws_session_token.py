"""Tests for AWS temporary (STS) credential support: the optional session_token.

All credentials and tokens are fabricated. boto3.Session is replaced by a recording fake, so no
AWS call is made. Run from backend/: `python -m pytest`.
"""
import logging

from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

TEMP_KEY_ID = "ASIADUMMYTEMPKEY12345"
LONG_TERM_KEY_ID = "AKIADUMMYACCESSKEY1"
SECRET = "DUMMYSECRETDUMMYSECRET"
TOKEN = "DUMMYSESSIONTOKEN-MARKER987-abcdefghijklmnopqrstuvwxyz"


class FakeSts:
    def get_caller_identity(self):
        return {"Account": "123456789012", "Arn": "arn:aws:sts::123456789012:assumed-role/dummy/session"}


class FakeCe:
    def get_cost_and_usage(self, **kwargs):
        return {"ResultsByTime": [{"TimePeriod": {"Start": "2026-11-01"}, "Groups": [], "Total": {}}]}


class FakePaginator:
    def paginate(self, **kwargs):
        return iter([])


class FakeEc2:
    def get_paginator(self, name):
        return FakePaginator()

    def describe_addresses(self):
        return {"Addresses": []}


class FakeRds:
    def get_paginator(self, name):
        return FakePaginator()


FAKE_CLIENTS = {"sts": FakeSts, "ce": FakeCe, "ec2": FakeEc2, "rds": FakeRds, "cloudwatch": FakeEc2}


def install_recording_session(monkeypatch, sts_error=None):
    """Replace boto3.Session; return the list of keyword arguments each Session was created with."""
    created = []
    clients_created = []

    class RecordingSession:
        def __init__(self, **kwargs):
            created.append(kwargs)

        def client(self, name, **kwargs):
            clients_created.append(name)
            if name == "sts" and sts_error is not None:
                raise_error = sts_error

                class FailingSts:
                    def get_caller_identity(self):
                        raise raise_error

                return FailingSts()
            return FAKE_CLIENTS[name]()

    monkeypatch.setattr("app.api.routes.boto3.Session", RecordingSession)
    return created, clients_created


def test_temporary_credentials_pass_session_token_to_boto3(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    created, _ = install_recording_session(monkeypatch)
    payload = {"access_key_id": TEMP_KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN, "region": "ap-south-1"}
    response = client.post("/api/cloud/aws/connect", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["connected"] is True and body["account_id"] == "123456789012"
    assert len(created) == 1
    assert created[0] == {
        "aws_access_key_id": TEMP_KEY_ID,
        "aws_secret_access_key": SECRET,
        "aws_session_token": TOKEN,
        "region_name": "ap-south-1",
    }
    for forbidden in (TOKEN, SECRET, "MARKER987"):
        assert forbidden not in response.text
        assert forbidden not in caplog.text


def test_long_term_credentials_without_session_token_still_work(monkeypatch):
    created, _ = install_recording_session(monkeypatch)
    payload = {"access_key_id": LONG_TERM_KEY_ID, "secret_access_key": SECRET, "region": "ap-south-1"}
    response = client.post("/api/cloud/aws/connect", json=payload)
    assert response.status_code == 200
    assert len(created) == 1
    assert created[0]["aws_session_token"] is None
    assert created[0]["aws_access_key_id"] == LONG_TERM_KEY_ID


def test_null_and_empty_session_token_are_treated_as_absent(monkeypatch):
    created, _ = install_recording_session(monkeypatch)
    for value in (None, ""):
        payload = {"access_key_id": LONG_TERM_KEY_ID, "secret_access_key": SECRET, "session_token": value}
        assert client.post("/api/cloud/aws/connect", json=payload).status_code == 200
    assert [kwargs["aws_session_token"] for kwargs in created] == [None, None]


def test_every_aws_endpoint_uses_the_central_session_with_the_token(monkeypatch):
    created, clients_created = install_recording_session(monkeypatch)
    payload = {"access_key_id": TEMP_KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN, "region": "ap-south-1"}
    for path in ("/api/cloud/aws/connect", "/api/cloud/aws/costs", "/api/cloud/aws/recommendations"):
        response = client.post(path, json=payload)
        assert response.status_code == 200, path
        assert TOKEN not in response.text and SECRET not in response.text
    # connect (sts), costs (ce), recommendations (ec2, rds): one session each, all carrying the token.
    assert len(created) == 3
    assert all(kwargs["aws_session_token"] == TOKEN for kwargs in created)
    assert {"sts", "ce", "ec2", "rds"} <= set(clients_created)


def test_authentication_failure_does_not_expose_token_or_secret(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    error = ClientError({"Error": {"Code": "InvalidClientTokenId", "Message": f"bad {TOKEN} {SECRET}"}}, "GetCallerIdentity")
    install_recording_session(monkeypatch, sts_error=error)
    payload = {"access_key_id": TEMP_KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN}
    response = client.post("/api/cloud/aws/connect", json=payload)
    assert response.status_code == 401
    assert response.json() == {
        "detail": "AWS does not recognise this access key ID. Check that it was copied correctly and is still active.",
        "code": "invalid_key",
    }
    for forbidden in (TOKEN, SECRET, "MARKER987"):
        assert forbidden not in response.text
        assert forbidden not in caplog.text


def test_invalid_session_token_type_does_not_echo_token_or_secret():
    payload = {"access_key_id": TEMP_KEY_ID, "secret_access_key": SECRET, "session_token": {"nested": TOKEN}}
    response = client.post("/api/cloud/aws/connect", json=payload)
    assert response.status_code == 422
    for forbidden in (TOKEN, SECRET, TEMP_KEY_ID, "MARKER987"):
        assert forbidden not in response.text
    detail = response.json()["detail"]
    assert detail and all(set(entry) == {"loc", "msg", "type"} for entry in detail)
    assert any(entry["loc"][-1] == "session_token" for entry in detail)


def test_missing_secret_with_token_present_does_not_echo_whole_body():
    payload = {"access_key_id": TEMP_KEY_ID, "session_token": TOKEN}
    response = client.post("/api/cloud/aws/connect", json=payload)
    assert response.status_code == 422
    for forbidden in (TOKEN, TEMP_KEY_ID, "MARKER987"):
        assert forbidden not in response.text
    assert any(e["loc"][-1] == "secret_access_key" and e["type"] == "missing" for e in response.json()["detail"])


def test_malformed_json_containing_token_is_not_echoed():
    raw = '{"session_token": "' + TOKEN  # truncated, invalid JSON
    response = client.post("/api/cloud/aws/connect", content=raw, headers={"Content-Type": "application/json"})
    assert response.status_code == 422
    assert TOKEN not in response.text and "MARKER987" not in response.text
