"""Tests for the multi-region AWS inventory (POST /api/cloud/aws/inventory).

No AWS calls are made. Every AWS client is a real botocore client wrapped in a Stubber, so each
stubbed response is validated against the AWS service model and any call that was not stubbed
fails. All credentials are fabricated. Run from backend/: `python -m pytest`.
"""
import logging
import threading
import time
from datetime import date, datetime, timedelta, timezone

import boto3
import pytest
from botocore.stub import ANY, Stubber
from fastapi.testclient import TestClient

from app.main import app
from app.services import aws_inventory as inv
from app.services.aws_inventory import AwsCredentials, InventoryAuthError, ScanSettings, run_inventory

client = TestClient(app)

KEY_ID = "AKIADUMMYACCESSKEY1"
SECRET = "SENTINELSECRETVALUE0123456789"
TOKEN = "SENTINELSESSIONTOKEN0123456789"
CREDS = AwsCredentials(KEY_ID, SECRET, TOKEN)
ACCOUNT = "123456789012"
WHEN = datetime(2024, 5, 1, 12, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def clean_scan_env(monkeypatch):
    """ScanSettings.from_env() reads these. A developer's shell must not change test results."""
    for name in ("AWS_SCAN_MAX_WORKERS", "AWS_SCAN_TIMEOUT_SECONDS", "AWS_INVENTORY_MAX_RESOURCES"):
        monkeypatch.delenv(name, raising=False)


class Err:
    """Marks a stubbed AWS error response."""

    def __init__(self, code, status=403, message="stub"):
        self.code, self.status, self.message = code, status, message


class Env:
    """Stubbed AWS: one real client per (service, region), a recording session factory."""

    def __init__(self):
        self.clients = {}
        self.stubbers = {}
        self.sessions = []  # (thread name, session)
        self.requested = []  # (service, region) the code asked for
        self.unexpected = []
        self.blocking = {}  # region -> threading.Event that releases a blocked region
        self.metric_calls = []  # (query count, window) per get_metric_data call

    def stub(self, service, region):
        key = (service, region)
        if key not in self.clients:
            real = boto3.session.Session(aws_access_key_id=KEY_ID, aws_secret_access_key="DUMMYSECRETDUMMYSECRET").client(service, region_name=region)
            stubber = Stubber(real)
            stubber.activate()
            self.clients[key], self.stubbers[key] = real, stubber
            if service == "cloudwatch":
                real.meta.events.register("provide-client-params.cloudwatch.GetMetricData", self._record_metric_call)
        return self.stubbers[key]

    def _record_metric_call(self, params, **kwargs):
        self.metric_calls.append((len(params["MetricDataQueries"]), params["EndTime"] - params["StartTime"]))

    def factory(self, creds):
        session = FakeSession(self)
        self.sessions.append((threading.current_thread().name, session))
        return session

    def assert_done(self):
        assert self.unexpected == []
        for stubber in self.stubbers.values():
            stubber.assert_no_pending_responses()


class FakeSession:
    def __init__(self, env):
        self.env = env

    def client(self, service, region_name=None, config=None):
        region = region_name or "us-east-1"
        self.env.requested.append((service, region))
        if region in self.env.blocking:
            return BlockingClient(self.env.blocking[region])
        key = (service, region)
        if key not in self.env.clients:
            self.env.unexpected.append(key)
            raise AssertionError(f"unexpected client {key}")
        return self.env.clients[key]


class BlockingClient:
    """Stands in for a region that hangs until the test releases it."""

    def __init__(self, event):
        self.event = event

    def get_paginator(self, name):
        event = self.event

        class Paginator:
            def paginate(self, **kwargs):
                event.wait(10)
                return iter([])

        return Paginator()

    def describe_addresses(self):
        self.event.wait(10)
        return {"Addresses": []}


def put(env, service, region, operation, response, expected=None):
    stubber = env.stub(service, region)
    if isinstance(response, Err):
        stubber.add_client_error(operation, service_error_code=response.code, service_message=response.message, http_status_code=response.status)
    else:
        stubber.add_response(operation, response, expected)


REGION_CALLS = [
    ("ec2", "describe_instances", {"Reservations": []}),
    ("ec2", "describe_volumes", {"Volumes": []}),
    ("ec2", "describe_snapshots", {"Snapshots": []}),
    ("ec2", "describe_addresses", {"Addresses": []}),
    ("ec2", "describe_nat_gateways", {"NatGateways": []}),
    ("elbv2", "describe_load_balancers", {"LoadBalancers": []}),
    ("elb", "describe_load_balancers", {"LoadBalancerDescriptions": []}),
    ("rds", "describe_db_instances", {"DBInstances": []}),
    ("lambda", "list_functions", {"Functions": []}),
    ("eks", "list_clusters", {"clusters": []}),
]


def stub_region(env, region, overrides=None, fail_all=None, error_message="stub"):
    """Stub the regional collectors in call order. `overrides` maps "service.operation" to a list
    of responses (pages) or Err. `fail_all` makes every call fail with that error code."""
    overrides = overrides or {}
    for service, operation, empty in REGION_CALLS:
        if fail_all:
            put(env, service, region, operation, Err(fail_all, 403, error_message))
            continue
        for response in overrides.get(f"{service}.{operation}", [empty]):
            put(env, service, region, operation, response)


def cost_response(groups, token=None, daily=None):
    result = {"TimePeriod": {"Start": "2024-05-01", "End": "2024-05-02"}, "Total": {}, "Groups": groups, "Estimated": False}
    if daily is not None:
        result["Total"] = {"UnblendedCost": {"Amount": str(daily[1]), "Unit": "USD"}}
        result["TimePeriod"]["Start"] = daily[0]
    response = {"ResultsByTime": [result]}
    if token:
        response["NextPageToken"] = token
    return response


def group(service, region, amount):
    return {"Keys": [service, region], "Metrics": {"UnblendedCost": {"Amount": str(amount), "Unit": "USD"}}}


def current_period_start():
    """First day of the period a run today would request (see inv._cost_period)."""
    return inv._cost_period(datetime.now(timezone.utc).date())[0].isoformat()


def stub_globals(env, regions, buckets=(), cost=True):
    """STS, region discovery, S3 and Cost Explorer. Add before the regional stubs: us-east-1's EC2
    client answers describe_regions first."""
    put(env, "sts", "us-east-1", "get_caller_identity", {"UserId": "AIDADUMMY", "Account": ACCOUNT, "Arn": f"arn:aws:iam::{ACCOUNT}:user/dummy"})
    put(env, "ec2", "us-east-1", "describe_regions", {"Regions": [{"RegionName": region} for region in regions]}, {"AllRegions": False})
    put(env, "s3", "us-east-1", "list_buckets", {"Buckets": [{"Name": name, "CreationDate": WHEN} for name, _ in buckets], "Owner": {"ID": "dummy"}})
    for name, location in buckets:
        put(env, "s3", "us-east-1", "get_bucket_location", {} if location is None else {"LocationConstraint": location})
    if cost:
        put(env, "ce", "us-east-1", "get_cost_and_usage", cost_response([group("Amazon EC2", "us-east-1", 4.5)]))
        put(env, "ce", "us-east-1", "get_cost_and_usage", cost_response([], daily=(current_period_start(), 4.5)))


def scan(env, regions="all", **settings):
    return run_inventory(CREDS, regions, settings=ScanSettings(**settings) if settings else ScanSettings(max_workers=4, timeout_seconds=30), session_factory=env.factory)


def statuses(result, region):
    return {item.service: item for item in result.scan_status if item.region == region}


def instance(number, state="running", name=None, tags=None):
    item = {
        "InstanceId": f"i-{number:08d}",
        "InstanceType": "m5.large",
        "State": {"Name": state, "Code": 16},
        "LaunchTime": WHEN,
    }
    all_tags = list(tags or [])
    if name:
        all_tags.append({"Key": "Name", "Value": name})
    if all_tags:
        item["Tags"] = all_tags
    return item


# ---------------------------------------------------------------------------
# Regions
# ---------------------------------------------------------------------------

def test_all_uses_only_enabled_regions():
    env = Env()
    stub_globals(env, ["eu-west-1", "us-east-1"])
    stub_region(env, "us-east-1")
    stub_region(env, "eu-west-1")
    result = scan(env)
    assert result.regions_requested == "all"
    assert result.regions_scanned == ["eu-west-1", "us-east-1"]
    assert result.cost.daily and all(result.cost.period_start <= item.date < result.cost.period_end for item in result.cost.daily)
    regional = {region for service, region in env.requested if service in {"elbv2", "rds", "lambda", "eks"}}
    assert regional == {"eu-west-1", "us-east-1"}
    env.assert_done()


def test_requested_region_that_is_not_enabled_is_skipped():
    env = Env()
    stub_globals(env, ["eu-west-1", "us-east-1"])
    stub_region(env, "us-east-1")
    result = scan(env, ["us-east-1", "ap-south-2"])
    assert result.regions_scanned == ["us-east-1"]
    skipped = [item for item in result.scan_status if item.region == "ap-south-2"]
    assert len(skipped) == 1 and skipped[0].status == "skipped" and skipped[0].reason == "not enabled"
    assert all(region != "ap-south-2" for _, region in env.requested)
    env.assert_done()


@pytest.mark.parametrize("regions", [
    "everything", ["US-EAST-1"], ["us-east-1; DROP"], ["us-east-1\n"], [""], [], ["us-east"], [5],
    [f"us-east-{n}" for n in range(1, 32)],
])
def test_invalid_region_codes_return_422_without_echo(regions):
    payload = {"access_key_id": KEY_ID, "secret_access_key": SECRET, "regions": regions}
    response = client.post("/api/cloud/aws/inventory", json=payload)
    assert response.status_code == 422
    assert SECRET not in response.text and KEY_ID not in response.text
    for entry in response.json()["detail"]:
        assert set(entry) == {"loc", "msg", "type"}
    if isinstance(regions, list):
        for code in regions:
            if isinstance(code, str) and len(code) > 3:
                assert code not in response.text
    else:
        assert regions not in response.text


def test_valid_region_list_is_accepted_by_validation():
    from app.services.aws_inventory_models import AWSInventoryRequest

    request = AWSInventoryRequest(access_key_id=KEY_ID, secret_access_key=SECRET, regions=["us-east-1", "us-east-1", "ap-south-1", "us-gov-west-1"])
    assert request.regions == ["us-east-1", "ap-south-1", "us-gov-west-1"]
    assert AWSInventoryRequest(access_key_id=KEY_ID, secret_access_key=SECRET).regions == "all"


def test_each_region_worker_creates_its_own_session():
    env = Env()
    regions = ["eu-west-1", "us-east-1", "us-west-2"]
    stub_globals(env, regions)
    for region in regions:
        stub_region(env, region)
    scan(env)
    worker_sessions = [session for thread, session in env.sessions if thread.startswith("aws-region")]
    assert len(worker_sessions) == len(regions)
    assert len({id(session) for session in worker_sessions}) == len(regions)
    # The caller check, region discovery, S3 and cost each also use a session of their own.
    assert len({id(session) for _, session in env.sessions}) == len(env.sessions)
    env.assert_done()


def test_default_session_factory_builds_a_boto3_session_per_call(monkeypatch):
    created = []

    class Recorder:
        def __init__(self, **kwargs):
            created.append(kwargs)

    monkeypatch.setattr("app.services.aws_inventory.boto3.Session", Recorder)
    first, second = inv._default_session_factory(CREDS), inv._default_session_factory(CREDS)
    assert first is not second and len(created) == 2
    assert created[0]["aws_session_token"] == TOKEN


# ---------------------------------------------------------------------------
# Collectors
# ---------------------------------------------------------------------------

def test_collectors_map_two_pages_into_the_schema():
    env = Env()
    long_tags = [{"Key": f"k{n}", "Value": "x" * 300} for n in range(25)]
    stub_globals(env, ["us-east-1"])
    stub_region(env, "us-east-1", {
        "ec2.describe_instances": [
            {"Reservations": [{"Instances": [instance(1, "stopped", name="web-1", tags=long_tags)]}], "NextToken": "t1"},
            {"Reservations": [{"Instances": [instance(2, "terminated")]}]},
        ],
        "ec2.describe_volumes": [
            {"Volumes": [{"VolumeId": "vol-1", "Size": 100, "State": "available", "AvailabilityZone": "us-east-1a", "CreateTime": WHEN, "Tags": [{"Key": "Name", "Value": "data"}]}], "NextToken": "t1"},
            {"Volumes": [{"VolumeId": "vol-2", "Size": 8, "State": "in-use", "AvailabilityZone": "us-east-1b", "CreateTime": WHEN}]},
        ],
        "ec2.describe_snapshots": [
            {"Snapshots": [{"SnapshotId": "snap-1", "State": "completed", "VolumeSize": 50, "StartTime": WHEN}], "NextToken": "t1"},
            {"Snapshots": [{"SnapshotId": "snap-2", "State": "completed", "VolumeSize": 10, "StartTime": WHEN}]},
        ],
        "ec2.describe_addresses": [{"Addresses": [
            {"AllocationId": "eipalloc-1", "PublicIp": "203.0.113.1", "AssociationId": "eipassoc-1"},
            {"AllocationId": "eipalloc-2", "PublicIp": "203.0.113.2"},
        ]}],
        "ec2.describe_nat_gateways": [
            {"NatGateways": [{"NatGatewayId": "nat-1", "State": "available", "CreateTime": WHEN, "ConnectivityType": "public"}], "NextToken": "t1"},
            {"NatGateways": [{"NatGatewayId": "nat-2", "State": "available", "CreateTime": WHEN}]},
        ],
        "elbv2.describe_load_balancers": [
            {"LoadBalancers": [{"LoadBalancerArn": "arn:aws:elasticloadbalancing:us-east-1:1:loadbalancer/app/a/1", "LoadBalancerName": "a", "Type": "application", "State": {"Code": "active"}, "CreatedTime": WHEN}], "NextMarker": "m1"},
            {"LoadBalancers": [{"LoadBalancerArn": "arn:aws:elasticloadbalancing:us-east-1:1:loadbalancer/net/b/2", "LoadBalancerName": "b", "Type": "network"}]},
        ],
        "elb.describe_load_balancers": [
            {"LoadBalancerDescriptions": [{"LoadBalancerName": "classic-1", "CreatedTime": WHEN}], "NextMarker": "m1"},
            {"LoadBalancerDescriptions": [{"LoadBalancerName": "classic-2"}]},
        ],
        "rds.describe_db_instances": [
            {"DBInstances": [{"DBInstanceIdentifier": "db-1", "DBInstanceArn": "arn:aws:rds:us-east-1:1:db:db-1", "DBInstanceStatus": "available", "Engine": "postgres", "DBInstanceClass": "db.t3.medium", "InstanceCreateTime": WHEN, "TagList": [{"Key": "Name", "Value": "orders-db"}]}], "Marker": "m1"},
            {"DBInstances": [{"DBInstanceIdentifier": "db-2", "DBInstanceStatus": "stopped", "Engine": "mysql", "DBInstanceClass": "db.t3.small"}]},
        ],
        "lambda.list_functions": [
            {"Functions": [{"FunctionName": "fn-1", "FunctionArn": "arn:aws:lambda:us-east-1:1:function:fn-1", "Runtime": "python3.12", "MemorySize": 128, "State": "Active"}], "NextMarker": "m1"},
            {"Functions": [{"FunctionName": "fn-2", "FunctionArn": "arn:aws:lambda:us-east-1:1:function:fn-2", "MemorySize": 512}]},
        ],
        "eks.list_clusters": [{"clusters": ["c1"], "nextToken": "t1"}, {"clusters": ["c2"]}],
    })
    put(env, "eks", "us-east-1", "describe_cluster", {"cluster": {"name": "c1", "arn": "arn:aws:eks:us-east-1:1:cluster/c1", "status": "ACTIVE", "version": "1.30", "createdAt": WHEN, "tags": {"team": "core"}}})
    put(env, "eks", "us-east-1", "describe_cluster", {"cluster": {"name": "c2", "status": "CREATING"}})
    result = scan(env)

    by_type = {}
    for resource in result.resources:
        by_type.setdefault(resource.resource_type, {})[resource.id] = resource
    assert {key: len(value) for key, value in by_type.items()} == {
        "instance": 2, "volume": 2, "snapshot": 2, "elastic-ip": 2, "nat-gateway": 2,
        "application-load-balancer": 1, "network-load-balancer": 1, "classic-load-balancer": 2,
        "db-instance": 2, "function": 2, "cluster": 2,
    }
    web = by_type["instance"]["i-00000001"]
    assert (web.name, web.service, web.state, web.size, web.region) == ("web-1", "EC2", "stopped", "m5.large", "us-east-1")
    assert web.arn == f"arn:aws:ec2:us-east-1:{ACCOUNT}:instance/i-00000001"
    assert web.created_at == "2024-05-01T12:00:00Z"
    assert len(web.tags) == 20 and all(len(value) == 256 for value in web.tags.values())
    assert by_type["volume"]["vol-1"].size == "100 GiB" and by_type["volume"]["vol-1"].name == "data"
    assert by_type["snapshot"]["snap-1"].size == "50 GiB"
    assert by_type["snapshot"]["snap-1"].arn == "arn:aws:ec2:us-east-1::snapshot/snap-1"
    assert by_type["elastic-ip"]["eipalloc-2"].state == "unassociated"
    assert by_type["db-instance"]["db-1"].size == "postgres db.t3.medium" and by_type["db-instance"]["db-1"].name == "orders-db"
    assert by_type["function"]["fn-1"].size == "python3.12 128 MB"
    assert by_type["cluster"]["c1"].size == "Kubernetes 1.30" and by_type["cluster"]["c1"].tags == {"team": "core"}
    assert all(item.status == "scanned" for item in result.scan_status if item.region == "us-east-1")

    # Findings: unattached volume and unassociated Elastic IP, each linked to its resource. RDS has none.
    ids = {finding.id: finding for finding in result.findings}
    assert set(ids) == {"unattached-volume:us-east-1:vol-1", "unassociated-eip:us-east-1:eipalloc-2"}
    assert ids["unattached-volume:us-east-1:vol-1"].resource_id == "vol-1"
    assert by_type["volume"]["vol-1"].finding_ids == ["unattached-volume:us-east-1:vol-1"]
    assert by_type["elastic-ip"]["eipalloc-2"].finding_ids == ["unassociated-eip:us-east-1:eipalloc-2"]
    assert all(finding.estimated_monthly_saving is None for finding in result.findings)
    assert not any(finding.service == "RDS" for finding in result.findings)
    env.assert_done()


def test_s3_lists_buckets_once_and_maps_locations():
    env = Env()
    stub_globals(env, ["us-east-1", "eu-west-1"], buckets=[("b-default", None), ("b-eu", "EU"), ("b-asia", "ap-south-1")])
    stub_region(env, "us-east-1")
    stub_region(env, "eu-west-1")
    result = scan(env)
    buckets = {item.id: item for item in result.resources if item.service == "S3"}
    assert {name: bucket.region for name, bucket in buckets.items()} == {"b-default": "us-east-1", "b-eu": "eu-west-1", "b-asia": "ap-south-1"}
    assert buckets["b-eu"].arn == "arn:aws:s3:::b-eu"
    assert sum(1 for service, _ in env.requested if service == "s3") == 1  # one S3 client, one list_buckets
    assert statuses(result, "global")["S3"].status == "scanned"
    env.assert_done()  # a second list_buckets would have raised: only one response was stubbed


def test_low_cpu_findings_use_two_batched_metric_calls_for_600_instances():
    env = Env()
    stub_globals(env, ["us-east-1"])
    reservations = [{"Instances": [instance(n, name=f"node-{n}") for n in range(start, start + 300)]} for start in (0, 300)]
    stub_region(env, "us-east-1", {"ec2.describe_instances": [{"Reservations": reservations}]})

    def metric(index, values):
        return {"Id": f"m{index}", "Label": "CPUUtilization", "Values": values, "Timestamps": [WHEN] * len(values), "StatusCode": "Complete"}

    low, busy = [1.0] * 24, [50.0] * 24
    put(env, "cloudwatch", "us-east-1", "get_metric_data", {"MetricDataResults": [metric(0, low), metric(1, busy), metric(2, [1.0] * 10)]})
    put(env, "cloudwatch", "us-east-1", "get_metric_data", {"MetricDataResults": [metric(0, low)]})
    result = scan(env)

    assert [count for count, _ in env.metric_calls] == [500, 100]
    assert all(window == timedelta(days=7) for _, window in env.metric_calls)
    cpu = [finding for finding in result.findings if finding.id.startswith("low-cpu")]
    assert [finding.resource_id for finding in cpu] == ["i-00000000", "i-00000500"]  # second batch maps back to instance 500
    assert cpu[0].detail.startswith("node-0 averaged under 5% CPU")
    assert cpu[0].risk == "medium" and cpu[0].estimated_monthly_saving is None
    linked = {item.id: item.finding_ids for item in result.resources if item.resource_type == "instance"}
    assert linked["i-00000000"] == ["low-cpu:us-east-1:i-00000000"]
    assert linked["i-00000500"] == ["low-cpu:us-east-1:i-00000500"]
    assert linked["i-00000001"] == [] and linked["i-00000002"] == []
    env.assert_done()


# ---------------------------------------------------------------------------
# Statuses and failures
# ---------------------------------------------------------------------------

def test_access_denied_and_opt_in_are_isolated_per_service_and_region():
    env = Env()
    stub_globals(env, ["us-east-1", "eu-west-1", "ap-east-1"])
    stub_region(env, "us-east-1", {"lambda.list_functions": [Err("AccessDeniedException")]})
    stub_region(env, "eu-west-1")
    stub_region(env, "ap-east-1", fail_all="OptInRequired")
    result = scan(env)

    denied = statuses(result, "us-east-1")
    assert denied["Lambda"].status == "access_denied" and denied["Lambda"].error_code == "AccessDeniedException"
    assert all(item.status == "scanned" for service, item in denied.items() if service != "Lambda")
    assert all(item.status == "scanned" for item in statuses(result, "eu-west-1").values())
    opt_in = statuses(result, "ap-east-1")
    assert all(item.status == "not_enabled" and item.error_code == "OptInRequired" for service, item in opt_in.items() if service != "CloudWatch")
    assert opt_in["CloudWatch"].status == "skipped"
    # Every region has an entry for every service.
    assert all(len(statuses(result, region)) == len(inv.REGION_SERVICES) for region in ("us-east-1", "eu-west-1", "ap-east-1"))
    env.assert_done()


def test_classification_of_error_codes():
    def error(code):
        from botocore.exceptions import ClientError
        return ClientError({"Error": {"Code": code, "Message": "secret message"}}, "Op")

    assert inv.classify(error("AccessDenied")) == "access_denied"
    assert inv.classify(error("AccessDeniedException")) == "access_denied"
    assert inv.classify(error("UnauthorizedOperation")) == "access_denied"
    assert inv.classify(error("OptInRequired")) == "not_enabled"
    assert inv.classify(error("AuthFailure")) == "not_enabled"
    assert inv.classify(error("Throttling")) == "error"
    assert inv.classify(ValueError("x")) == "error"
    assert inv.error_code(error("Throttling")) == "Throttling"
    assert inv.error_code(error("bad code with spaces and a very long message " * 3)) == "UnknownError"
    assert inv.error_code(ValueError("secret message")) == "ValueError"


class QuickClient:
    """Pure-Python client that answers instantly, so timing never depends on botocore speed."""

    def __init__(self, pages=None, regions=()):
        self.pages = pages or {}
        self.regions = regions

    def get_paginator(self, name):
        pages = self.pages.get(name, [{}])

        class Paginator:
            def paginate(self, **kwargs):
                return iter(pages)

        return Paginator()

    def get_caller_identity(self):
        return {"UserId": "x", "Account": ACCOUNT, "Arn": f"arn:aws:iam::{ACCOUNT}:user/dummy"}

    def describe_regions(self, **kwargs):
        return {"Regions": [{"RegionName": region} for region in self.regions]}

    def describe_addresses(self):
        return {"Addresses": []}

    def list_buckets(self):
        return {"Buckets": []}

    def get_cost_and_usage(self, **kwargs):
        return {"ResultsByTime": []}


def test_slow_region_times_out_and_the_response_still_returns():
    """One region hangs on an Event (no sleeps). Everything else is pure Python and answers in
    microseconds, so only the hung region can reach the 0.5 s deadline."""
    release = threading.Event()
    volume_pages = {"describe_volumes": [{"Volumes": [{"VolumeId": "vol-9", "Size": 1, "State": "in-use"}]}]}

    class Session:
        def client(self, service, region_name=None, config=None):
            region = region_name or "us-east-1"
            if region == "eu-west-1":
                return BlockingClient(release)
            pages = volume_pages if (service, region) == ("ec2", "us-east-1") else None
            return QuickClient(pages, regions=["us-east-1", "eu-west-1"])

    started = time.monotonic()
    try:
        result = run_inventory(CREDS, "all", settings=ScanSettings(max_workers=4, timeout_seconds=0.5), session_factory=lambda creds: Session())
        elapsed = time.monotonic() - started
    finally:
        release.set()  # lets the hung worker thread finish
    assert elapsed < 5  # returned at the deadline, not after the 10 s the hung region would take
    assert len(statuses(result, "eu-west-1")) == len(inv.REGION_SERVICES)
    assert all(item.status == "timeout" for item in statuses(result, "eu-west-1").values())
    assert all(item.status == "scanned" for item in statuses(result, "us-east-1").values())
    assert any(item.id == "vol-9" for item in result.resources)
    assert result.regions_scanned == ["eu-west-1", "us-east-1"]
    assert statuses(result, "global")["S3"].status == "scanned"


def test_sts_failure_returns_401(monkeypatch):
    env = Env()
    put(env, "sts", "us-east-1", "get_caller_identity", Err("InvalidClientTokenId", 403))
    with pytest.raises(InventoryAuthError):
        scan(env)

    env = Env()
    put(env, "sts", "us-east-1", "get_caller_identity", Err("InvalidClientTokenId", 403))
    monkeypatch.setattr(inv, "_default_session_factory", env.factory)
    response = client.post("/api/cloud/aws/inventory", json={"access_key_id": KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN})
    assert response.status_code == 401
    assert response.json() == {"detail": inv.AUTH_MESSAGES["invalid_key"], "code": "invalid_key"}


# ---------------------------------------------------------------------------
# Credential check: fixed message and code per AWS error code
# ---------------------------------------------------------------------------

EXPIRED = "These temporary credentials have expired. Get a fresh access key, secret and session token and try again."
INVALID_KEY = "AWS does not recognise this access key ID. Check that it was copied correctly and is still active."
BAD_SECRET = "The secret access key does not match the access key ID."
GENERIC = "Unable to authenticate with AWS. Verify the credentials."
RAW_MARKER = "RAWAWSMESSAGE-MARKER-4711"


@pytest.mark.parametrize("aws_code, code, message", [
    ("ExpiredToken", "expired", EXPIRED),
    ("ExpiredTokenException", "expired", EXPIRED),
    ("RequestExpired", "expired", EXPIRED),
    ("InvalidClientTokenId", "invalid_key", INVALID_KEY),
    ("SignatureDoesNotMatch", "bad_secret", BAD_SECRET),
    ("AccessDenied", "auth_failed", GENERIC),
    ("Throttling", "auth_failed", GENERIC),
    ("SomethingElseEntirely", "auth_failed", GENERIC),
])
def test_credential_error_codes_map_to_fixed_messages(monkeypatch, caplog, aws_code, code, message):
    caplog.set_level(logging.DEBUG)
    env = Env()
    # The raw AWS message carries the sentinel secret and key ID: neither may come back.
    put(env, "sts", "us-east-1", "get_caller_identity", Err(aws_code, 403, f"{RAW_MARKER} {SECRET} {KEY_ID}"))
    monkeypatch.setattr(inv, "_default_session_factory", env.factory)
    response = client.post("/api/cloud/aws/inventory", json={"access_key_id": KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN})
    assert response.status_code == 401
    assert response.json() == {"detail": message, "code": code}
    for forbidden in (RAW_MARKER, SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text
        assert forbidden not in caplog.text
    env.assert_done()


def test_non_aws_failure_during_the_credential_check_is_auth_failed(monkeypatch):
    from botocore.exceptions import EndpointConnectionError

    class BrokenSts:
        def get_caller_identity(self):
            raise EndpointConnectionError(endpoint_url=f"https://{RAW_MARKER}.example.invalid/")

    class Session:
        def client(self, service, region_name=None, config=None):
            return BrokenSts()

    monkeypatch.setattr(inv, "_default_session_factory", lambda creds: Session())
    response = client.post("/api/cloud/aws/inventory", json={"access_key_id": KEY_ID, "secret_access_key": SECRET})
    assert response.status_code == 401
    assert response.json() == {"detail": GENERIC, "code": "auth_failed"}
    assert RAW_MARKER not in response.text


def test_auth_error_object_never_exposes_the_aws_message():
    error = InventoryAuthError("bad_secret")
    assert (error.code, error.message, str(error)) == ("bad_secret", BAD_SECRET, "bad_secret")
    assert InventoryAuthError("not-a-real-code").code == "auth_failed"
    assert InventoryAuthError().message == GENERIC
    assert set(inv.AUTH_MESSAGES) == {"expired", "invalid_key", "bad_secret", "auth_failed"}


def test_region_discovery_failure_does_not_fail_the_request():
    env = Env()
    put(env, "sts", "us-east-1", "get_caller_identity", {"UserId": "x", "Account": ACCOUNT, "Arn": f"arn:aws:iam::{ACCOUNT}:user/dummy"})
    put(env, "ec2", "us-east-1", "describe_regions", Err("UnauthorizedOperation"))
    put(env, "s3", "us-east-1", "list_buckets", {"Buckets": []})
    put(env, "ce", "us-east-1", "get_cost_and_usage", Err("AccessDeniedException"))
    result = scan(env)
    assert result.regions_scanned == []
    assert statuses(result, "global")["Region discovery"].status == "access_denied"
    assert statuses(result, "global")["Cost Explorer"].status == "access_denied"
    assert result.cost is None
    env.assert_done()


def test_resource_limit_sets_truncated():
    env = Env()
    stub_globals(env, ["us-east-1"])
    volumes = [{"VolumeId": f"vol-{n}", "Size": 1, "State": "in-use"} for n in range(5)]
    stub_region(env, "us-east-1", {"ec2.describe_volumes": [{"Volumes": volumes}]})
    result = scan(env, max_workers=2, timeout_seconds=30, max_resources=3)
    assert result.truncated is True and len(result.resources) == 3

    env = Env()
    stub_globals(env, ["us-east-1"])
    stub_region(env, "us-east-1", {"ec2.describe_volumes": [{"Volumes": volumes}]})
    result = scan(env, max_workers=2, timeout_seconds=30, max_resources=5)
    assert result.truncated is False and len(result.resources) == 5


# ---------------------------------------------------------------------------
# Cost
# ---------------------------------------------------------------------------

def cost_client(env):
    put_env = env.stub("ce", "us-east-1")
    return env.clients[("ce", "us-east-1")], put_env


def test_cost_pages_are_merged_and_regions_are_mapped():
    env = Env()
    ce, stubber = cost_client(env)
    period = {"Start": "2024-05-01", "End": "2024-05-16"}
    monthly = {"TimePeriod": period, "Granularity": "MONTHLY", "Metrics": ["UnblendedCost"],
               "GroupBy": [{"Type": "DIMENSION", "Key": "SERVICE"}, {"Type": "DIMENSION", "Key": "REGION"}]}
    stubber.add_response("get_cost_and_usage", cost_response([group("Amazon EC2", "us-east-1", 10), group("Amazon EC2", "NoRegion", 5), group("AWS Lambda", "eu-west-1", 3)], token="p2"), monthly)
    stubber.add_response("get_cost_and_usage", cost_response([group("Amazon EC2", "us-east-1", 2.5), group("AWS Lambda", "", 1)]), {**monthly, "NextPageToken": "p2"})
    daily = {"TimePeriod": period, "Granularity": "DAILY", "Metrics": ["UnblendedCost"]}
    stubber.add_response("get_cost_and_usage", cost_response([], token="d2", daily=("2024-05-01", 4)), daily)
    stubber.add_response("get_cost_and_usage", cost_response([], daily=("2024-05-02", 6.5)), {**daily, "NextPageToken": "d2"})

    ctx = inv._Context(deadline=time.monotonic() + 30, clock=time.monotonic)
    cost = inv._collect_cost(ctx, ce, date(2024, 5, 15))
    assert (cost.period_start, cost.period_end, cost.period_note) == ("2024-05-01", "2024-05-16", None)
    assert cost.currency == "USD" and cost.total == 21.5
    assert {item.service: item.amount for item in cost.by_service} == {"Amazon EC2": 17.5, "AWS Lambda": 4.0}
    assert {item.region: item.amount for item in cost.by_region} == {"us-east-1": 12.5, "global": 6.0, "eu-west-1": 3.0}
    assert [(item.date, item.amount) for item in cost.daily] == [("2024-05-01", 4.0), ("2024-05-02", 6.5)]
    assert all(cost.period_start <= item.date < cost.period_end for item in cost.daily)
    assert [item.region for item in cost.by_region][0] == "us-east-1"  # sorted by amount, largest first
    stubber.assert_no_pending_responses()


def test_daily_entries_outside_the_period_are_dropped():
    env = Env()
    ce, stubber = cost_client(env)
    period = {"Start": "2024-05-01", "End": "2024-05-16"}
    stubber.add_response("get_cost_and_usage", cost_response([group("Amazon EC2", "us-east-1", 3)]), None)

    def day(date_, amount):
        return {"TimePeriod": {"Start": date_, "End": date_}, "Total": {"UnblendedCost": {"Amount": str(amount), "Unit": "USD"}}, "Groups": [], "Estimated": False}

    # Cost Explorer should only return days inside the requested period. Whatever comes back, only
    # period_start <= date < period_end is kept (the end date itself is excluded).
    stubber.add_response("get_cost_and_usage", {"ResultsByTime": [
        day("2024-04-30", 9), day("2024-05-01", 1), day("2024-05-15", 2), day("2024-05-16", 8), day("2024-06-01", 7),
    ]}, None)
    ctx = inv._Context(deadline=time.monotonic() + 30, clock=time.monotonic)
    cost = inv._collect_cost(ctx, ce, date(2024, 5, 15))
    assert [(item.date, item.amount) for item in cost.daily] == [("2024-05-01", 1.0), ("2024-05-15", 2.0)]
    assert all(period["Start"] <= item.date < period["End"] for item in cost.daily)
    assert cost.total == 3.0  # the daily filter does not touch the monthly total
    stubber.assert_no_pending_responses()


def test_cost_on_the_first_of_the_month_uses_the_previous_month():
    assert inv._cost_period(date(2025, 3, 1))[:2] == (date(2025, 2, 1), date(2025, 3, 1))
    assert inv._cost_period(date(2025, 1, 1))[:2] == (date(2024, 12, 1), date(2025, 1, 1))
    assert inv._cost_period(date(2025, 3, 2)) == (date(2025, 3, 1), date(2025, 3, 3), None)

    env = Env()
    ce, stubber = cost_client(env)
    period = {"Start": "2025-02-01", "End": "2025-03-01"}
    stubber.add_response("get_cost_and_usage", cost_response([group("Amazon EC2", "us-east-1", 1)]), {"TimePeriod": period, "Granularity": "MONTHLY", "Metrics": ["UnblendedCost"], "GroupBy": ANY})
    stubber.add_response("get_cost_and_usage", cost_response([], daily=("2025-02-01", 1)), {"TimePeriod": period, "Granularity": "DAILY", "Metrics": ["UnblendedCost"]})
    ctx = inv._Context(deadline=time.monotonic() + 30, clock=time.monotonic)
    cost = inv._collect_cost(ctx, ce, date(2025, 3, 1))
    assert (cost.period_start, cost.period_end) == ("2025-02-01", "2025-03-01")
    assert cost.period_note and "previous full month" in cost.period_note
    stubber.assert_no_pending_responses()


# ---------------------------------------------------------------------------
# Secrets
# ---------------------------------------------------------------------------

def test_secret_and_token_never_appear_in_the_response_or_logs(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    env = Env()
    stub_globals(env, ["us-east-1", "eu-west-1"])
    stub_region(env, "us-east-1", {"lambda.list_functions": [Err("AccessDeniedException")]})
    stub_region(env, "eu-west-1", fail_all="OptInRequired")
    monkeypatch.setattr(inv, "_default_session_factory", env.factory)
    response = client.post("/api/cloud/aws/inventory", json={"access_key_id": KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN, "regions": "all"})
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"account_id", "scanned_at", "regions_requested", "regions_scanned", "resources", "findings", "cost", "scan_status", "truncated", "duration_ms"}
    assert body["account_id"] == ACCOUNT and body["scanned_at"].endswith("Z")
    for forbidden in (SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text
        assert forbidden not in caplog.text
    assert "AccessDeniedException" in response.text  # the code is reported, never the message
    assert "stub" not in response.text
    assert "exception_class=" in caplog.text  # failures are logged with the class name only
    for record in caplog.records:
        assert record.exc_info is None
    assert SECRET not in repr(CREDS) and TOKEN not in repr(CREDS) and KEY_ID not in repr(CREDS)


def test_no_raw_aws_message_reaches_the_response(monkeypatch, caplog):
    """Every AWS error in this scan carries a sentinel message. None of it may come back: scan_status
    holds only error codes, `reason` and our own fixed text."""
    caplog.set_level(logging.DEBUG)
    env = Env()
    put(env, "sts", "us-east-1", "get_caller_identity", {"UserId": "x", "Account": ACCOUNT, "Arn": f"arn:aws:iam::{ACCOUNT}:user/dummy"})
    put(env, "ec2", "us-east-1", "describe_regions", {"Regions": [{"RegionName": "us-east-1"}, {"RegionName": "eu-west-1"}]})
    put(env, "s3", "us-east-1", "list_buckets", {"Buckets": [{"Name": "b1", "CreationDate": WHEN}]})
    put(env, "s3", "us-east-1", "get_bucket_location", Err("AccessDenied", 403, RAW_MARKER))
    put(env, "ce", "us-east-1", "get_cost_and_usage", Err("AccessDeniedException", 403, RAW_MARKER))
    stub_region(env, "us-east-1", {
        "lambda.list_functions": [Err("AccessDeniedException", 403, RAW_MARKER)],
        "ec2.describe_volumes": [Err("UnauthorizedOperation", 403, RAW_MARKER)],
        "eks.list_clusters": [{"clusters": ["c1"]}],
    })
    put(env, "eks", "us-east-1", "describe_cluster", Err("AccessDeniedException", 403, RAW_MARKER))
    stub_region(env, "eu-west-1", fail_all="OptInRequired", error_message=RAW_MARKER)
    monkeypatch.setattr(inv, "_default_session_factory", env.factory)

    response = client.post("/api/cloud/aws/inventory", json={"access_key_id": KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN})
    assert response.status_code == 200
    for forbidden in (RAW_MARKER, SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text
        assert forbidden not in caplog.text
    statuses = response.json()["scan_status"]
    assert any(item["status"] != "scanned" for item in statuses)
    allowed_reasons = {None, "not enabled", "EC2 instances unavailable"}
    for item in statuses:
        assert set(item) == {"region", "service", "status", "error_code", "reason"}  # no free-text field exists
        assert item["reason"] in allowed_reasons
        assert item["error_code"] is None or item["error_code"] in {"AccessDenied", "AccessDeniedException", "UnauthorizedOperation", "OptInRequired"}
    env.assert_done()


def test_sts_failure_logs_no_secrets(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    env = Env()
    put(env, "sts", "us-east-1", "get_caller_identity", Err("InvalidClientTokenId"))
    monkeypatch.setattr(inv, "_default_session_factory", env.factory)
    response = client.post("/api/cloud/aws/inventory", json={"access_key_id": KEY_ID, "secret_access_key": SECRET, "session_token": TOKEN})
    assert response.status_code == 401
    for forbidden in (SECRET, TOKEN, KEY_ID):
        assert forbidden not in response.text and forbidden not in caplog.text
