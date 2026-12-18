"""Tests for POST /api/cloud/aws/recommendations error handling.

All credentials and endpoint strings are fabricated. No AWS calls are made: the boto3 session
factory is replaced with fakes. Run from backend/: `python -m pytest`.
"""
import logging

from botocore.exceptions import ClientError, ConnectTimeoutError, EndpointConnectionError, ReadTimeoutError
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

KEY_ID = "AKIADUMMYACCESSKEY1"
SECRET = "DUMMYSECRETDUMMYSECRET"
ENDPOINT_MARKER = "https://dummy-endpoint-MARKER123.example.invalid/"  # appears in the SDK exception message
PAYLOAD = {"access_key_id": KEY_ID, "secret_access_key": SECRET, "region": "ap-south-1"}
GENERIC_502 = {"detail": "Could not reach AWS to complete the scan. Please try again."}


class FakePaginator:
    def __init__(self, pages=None, error=None):
        self.pages, self.error = pages or [], error

    def paginate(self, **kwargs):
        if self.error:
            raise self.error
        return iter(self.pages)


class FakeClient:
    def __init__(self, paginators=None, addresses=None, error=None, metric_error=None):
        self.paginators = paginators or {}
        self.addresses = addresses if addresses is not None else []
        self.error = error
        self.metric_error = metric_error

    def get_paginator(self, name):
        if self.error:
            raise self.error
        return self.paginators.get(name, FakePaginator())

    def describe_addresses(self):
        if self.error:
            raise self.error
        return {"Addresses": self.addresses}

    def get_metric_statistics(self, **kwargs):
        if self.metric_error:
            raise self.metric_error
        return {"Datapoints": []}


class FakeSession:
    def __init__(self, **clients):
        self.clients = clients

    def client(self, name, **kwargs):
        return self.clients[name]


def use_session(monkeypatch, **clients):
    monkeypatch.setattr("app.api.routes.aws_session", lambda request: FakeSession(**clients))


def assert_safe_log(caplog, exception_class):
    text = caplog.text
    assert exception_class in text
    assert "aws/recommendations" in text
    for forbidden in (ENDPOINT_MARKER, "MARKER123", SECRET, KEY_ID):
        assert forbidden not in text
    for record in caplog.records:
        assert record.exc_info is None  # no traceback attached to log records
        assert ENDPOINT_MARKER not in record.getMessage()


def test_ec2_botocore_error_returns_generic_502(monkeypatch, caplog):
    caplog.set_level(logging.INFO)
    error = EndpointConnectionError(endpoint_url=ENDPOINT_MARKER)
    assert "MARKER123" in str(error)  # the SDK message really contains the marker
    use_session(monkeypatch, ec2=FakeClient(error=error), rds=FakeClient(), cloudwatch=FakeClient())
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    assert response.status_code == 502
    assert response.json() == GENERIC_502
    for forbidden in (ENDPOINT_MARKER, "MARKER123", SECRET, KEY_ID, "Traceback"):
        assert forbidden not in response.text
    assert_safe_log(caplog, "EndpointConnectionError")


def test_rds_botocore_error_returns_generic_502(monkeypatch, caplog):
    caplog.set_level(logging.INFO)
    use_session(
        monkeypatch,
        ec2=FakeClient(),
        rds=FakeClient(error=ReadTimeoutError(endpoint_url=ENDPOINT_MARKER)),
        cloudwatch=FakeClient(),
    )
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    assert response.status_code == 502
    assert response.json() == GENERIC_502
    assert ENDPOINT_MARKER not in response.text
    assert_safe_log(caplog, "ReadTimeoutError")


def test_cloudwatch_botocore_error_returns_generic_502(monkeypatch, caplog):
    caplog.set_level(logging.INFO)
    instances = [{"Reservations": [{"Instances": [{"InstanceId": "i-dummy1"}]}]}]
    use_session(
        monkeypatch,
        ec2=FakeClient(paginators={"describe_instances": FakePaginator(pages=instances)}),
        rds=FakeClient(),
        cloudwatch=FakeClient(metric_error=ConnectTimeoutError(endpoint_url=ENDPOINT_MARKER)),
    )
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    assert response.status_code == 502
    assert response.json() == GENERIC_502
    assert_safe_log(caplog, "ConnectTimeoutError")


def test_success_path_response_unchanged(monkeypatch):
    ec2 = FakeClient(
        paginators={
            "describe_instances": FakePaginator(pages=[{"Reservations": []}]),
            "describe_volumes": FakePaginator(
                pages=[{"Volumes": [
                    {"VolumeId": "vol-dummy1", "State": "available", "Size": 20, "AvailabilityZone": "ap-south-1a"},
                    {"VolumeId": "vol-dummy2", "State": "in-use", "Size": 8, "AvailabilityZone": "ap-south-1a"},
                ]}]
            ),
        },
        addresses=[{"AllocationId": "eipalloc-dummy1", "PublicIp": "203.0.113.10"}, {"AllocationId": "eipalloc-dummy2", "AssociationId": "eipassoc-1"}],
    )
    rds = FakeClient(
        paginators={"describe_db_instances": FakePaginator(pages=[{"DBInstances": [
            {"DBInstanceIdentifier": "db-dummy1", "DBInstanceStatus": "available", "DBInstanceClass": "db.t3.micro", "AllocatedStorage": 20},
            {"DBInstanceIdentifier": "db-dummy2", "DBInstanceStatus": "stopped"},
        ]}])}
    )
    use_session(monkeypatch, ec2=ec2, rds=rds, cloudwatch=FakeClient())
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"findings", "scan_status", "supported_checks", "note"}
    assert [(f["service"], f["id"]) for f in body["findings"]] == [
        ("EBS", "vol-dummy1"),
        ("EC2 / Elastic IP", "eipalloc-dummy1"),
        ("RDS", "db-dummy1"),
    ]
    assert body["scan_status"] == [
        {"service": "EC2 and EBS inventory", "status": "scanned"},
        {"service": "RDS inventory", "status": "scanned"},
    ]
    assert body["supported_checks"] == ["EC2 CPU metrics", "unattached EBS volumes", "unassociated Elastic IPs", "RDS inventory review"]
    assert all(f["estimated_monthly_saving"] is None for f in body["findings"])


def test_client_error_behaviour_unchanged(monkeypatch):
    denied = ClientError({"Error": {"Code": "UnauthorizedOperation", "Message": "dummy"}}, "DescribeInstances")
    use_session(monkeypatch, ec2=FakeClient(error=denied), rds=FakeClient(), cloudwatch=FakeClient())
    response = client.post("/api/cloud/aws/recommendations", json=PAYLOAD)
    assert response.status_code == 200
    assert response.json()["scan_status"] == [
        {"service": "EC2 and EBS inventory", "status": "permission_missing_or_unavailable", "message": "UnauthorizedOperation"},
        {"service": "RDS inventory", "status": "scanned"},
    ]
