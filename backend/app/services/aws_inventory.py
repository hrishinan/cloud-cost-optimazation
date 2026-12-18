"""Read-only, multi-region AWS inventory.

One call scans every enabled region of an account (plus S3 and Cost Explorer, which are global)
with per-service describe/list calls. There is no Resource Explorer or AWS Config dependency.
Every call here is a Describe*, List*, Get* or Cost Explorer query.

Rules this module follows:
* Only a failed credential check (sts:GetCallerIdentity) fails the whole request. A failing region
  or service is reported in `scan_status` and never stops the others.
* Each worker thread creates its own boto3.Session (sessions are not thread-safe).
* The secret, session token and access key ID are never logged, raised or returned. Logs carry only
  the route, region, service and exception class name. Statuses carry the AWS error code only.
"""
from __future__ import annotations

import logging
import os
import re
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.services.aws_inventory_models import (
    AmountByRegion,
    AmountByService,
    CostSummary,
    DailyAmount,
    InventoryFinding,
    InventoryResponse,
    Resource,
    ScanStatus,
)

logger = logging.getLogger(__name__)
ROUTE = "aws/inventory"

CLIENT_CONFIG = Config(
    connect_timeout=5,
    read_timeout=20,
    retries={"mode": "adaptive", "max_attempts": 5},
)

# Status names per region, in the order they are reported.
REGION_SERVICES = (
    "EC2 instances",
    "EBS volumes",
    "EBS snapshots",
    "Elastic IPs",
    "NAT gateways",
    "ELBv2",
    "ELB classic",
    "RDS",
    "Lambda",
    "EKS",
    "CloudWatch",
)

CPU_THRESHOLD_PERCENT = 5
CPU_WINDOW_DAYS = 7
CPU_MIN_DATAPOINTS = 24
METRIC_QUERIES_PER_CALL = 500
MAX_TAGS = 20
MAX_TAG_VALUE_LENGTH = 256


# Fixed, safe messages for a failed credential check, keyed by the `code` returned to the caller.
# The AWS error message and the submitted values are never used in them.
AUTH_MESSAGES = {
    "expired": "These temporary credentials have expired. Get a fresh access key, secret and session token and try again.",
    "invalid_key": "AWS does not recognise this access key ID. Check that it was copied correctly and is still active.",
    "bad_secret": "The secret access key does not match the access key ID.",
    "auth_failed": "Unable to authenticate with AWS. Verify the credentials.",
}

# AWS error code -> auth code. Any other failure is "auth_failed".
_AUTH_CODES = {
    "ExpiredToken": "expired",
    "ExpiredTokenException": "expired",
    "RequestExpired": "expired",
    "InvalidClientTokenId": "invalid_key",
    "SignatureDoesNotMatch": "bad_secret",
}


def auth_code_for(exc: BaseException) -> str:
    """expired | invalid_key | bad_secret | auth_failed for a failed credential check."""
    if isinstance(exc, ClientError):
        return _AUTH_CODES.get(error_code(exc), "auth_failed")
    return "auth_failed"


def auth_message(code: str, generic: str | None = None) -> str:
    """The fixed message for an auth code. `generic` replaces the text for auth_failed only."""
    if code == "auth_failed" and generic:
        return generic
    return AUTH_MESSAGES.get(code, AUTH_MESSAGES["auth_failed"])


class InventoryAuthError(Exception):
    """The credentials could not be verified (sts:GetCallerIdentity failed).

    `code` is one of expired | invalid_key | bad_secret | auth_failed and `message` is the matching
    fixed text from AUTH_MESSAGES.
    """

    def __init__(self, code: str = "auth_failed"):
        self.code = code if code in AUTH_MESSAGES else "auth_failed"
        self.message = AUTH_MESSAGES[self.code]
        super().__init__(self.code)  # the exception text is only the code, never AWS's message


class _DeadlineExceeded(Exception):
    pass


@dataclass(frozen=True, repr=False)
class AwsCredentials:
    access_key_id: str
    secret_access_key: str
    session_token: str | None = None

    def __repr__(self) -> str:  # never print secrets, even by accident
        return "AwsCredentials(<redacted>)"


@dataclass(frozen=True)
class ScanSettings:
    max_workers: int = 8
    timeout_seconds: float = 120
    max_resources: int = 5000

    @classmethod
    def from_env(cls) -> "ScanSettings":
        return cls(
            max_workers=_int_env("AWS_SCAN_MAX_WORKERS", 8),
            timeout_seconds=_int_env("AWS_SCAN_TIMEOUT_SECONDS", 120),
            max_resources=_int_env("AWS_INVENTORY_MAX_RESOURCES", 5000),
        )


def _int_env(name: str, default: int) -> int:
    try:
        value = int(os.getenv(name, ""))
    except ValueError:
        return default
    return value if value >= 1 else default


SessionFactory = Callable[[AwsCredentials], Any]


def _default_session_factory(creds: AwsCredentials):
    return boto3.Session(
        aws_access_key_id=creds.access_key_id,
        aws_secret_access_key=creds.secret_access_key,
        aws_session_token=creds.session_token or None,
    )


# ---------------------------------------------------------------------------
# Errors and status classification
# ---------------------------------------------------------------------------

_SAFE_CODE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")


def error_code(exc: BaseException) -> str:
    """The AWS error code, or the exception class name. Never the message."""
    if isinstance(exc, ClientError):
        code = str(exc.response.get("Error", {}).get("Code", ""))
        return code if _SAFE_CODE.match(code) else "UnknownError"
    return type(exc).__name__


def classify(exc: BaseException) -> str:
    if isinstance(exc, ClientError):
        code = error_code(exc)
        if code.startswith("AccessDenied") or code == "UnauthorizedOperation":
            return "access_denied"
        if code in ("OptInRequired", "AuthFailure"):
            return "not_enabled"
    return "error"


def _log_failure(region: str, service: str, exc: BaseException) -> None:
    logger.warning(
        "AWS inventory failure: route=%s region=%s service=%s exception_class=%s",
        ROUTE, region, service, type(exc).__name__,
    )


@dataclass
class _Context:
    deadline: float
    clock: Callable[[], float]

    def check(self) -> None:
        if self.clock() >= self.deadline:
            raise _DeadlineExceeded()


@dataclass
class _Collected:
    resources: list[Resource] = field(default_factory=list)
    findings: list[InventoryFinding] = field(default_factory=list)
    # Set when part of a collector failed but some results were kept.
    partial_error: BaseException | None = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    return str(value)


def _tag_dict(raw: Any) -> dict[str, str]:
    """Tags from a list of {Key, Value} or a plain dict: max 20 keys, values cut to 256 chars."""
    items = raw.items() if isinstance(raw, dict) else ((t.get("Key"), t.get("Value")) for t in (raw or []))
    tags: dict[str, str] = {}
    for key, value in items:
        if key is None or len(tags) >= MAX_TAGS:
            continue
        tags[str(key)] = ("" if value is None else str(value))[:MAX_TAG_VALUE_LENGTH]
    return tags


def _name_tag(raw: Any) -> str | None:
    items = raw.items() if isinstance(raw, dict) else ((t.get("Key"), t.get("Value")) for t in (raw or []))
    for key, value in items:
        if key == "Name" and value:
            return str(value)
    return None


def _pages(ctx: _Context, client: Any, operation: str, **kwargs):
    """Pages of a paginated operation; stops at the deadline."""
    for page in client.get_paginator(operation).paginate(**kwargs):
        ctx.check()
        yield page


def _chunks(items: list, size: int):
    for start in range(0, len(items), size):
        yield items[start:start + size]


@dataclass(frozen=True)
class _Identity:
    account_id: str
    partition: str


def _arn(identity: _Identity, service: str, region: str, resource: str, *, account: bool = True) -> str:
    return f"arn:{identity.partition}:{service}:{region}:{identity.account_id if account else ''}:{resource}"


# ---------------------------------------------------------------------------
# Regional collectors
# ---------------------------------------------------------------------------

def _collect_instances(ctx: _Context, ec2: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, ec2, "describe_instances"):
        for reservation in page.get("Reservations", []):
            for item in reservation.get("Instances", []):
                tags = item.get("Tags")
                out.resources.append(Resource(
                    id=item["InstanceId"],
                    arn=_arn(identity, "ec2", region, f"instance/{item['InstanceId']}"),
                    name=_name_tag(tags),
                    service="EC2",
                    resource_type="instance",
                    region=region,
                    state=(item.get("State") or {}).get("Name"),
                    size=item.get("InstanceType"),
                    created_at=_iso(item.get("LaunchTime")),
                    tags=_tag_dict(tags),
                ))
    return out


def _collect_volumes(ctx: _Context, ec2: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, ec2, "describe_volumes"):
        for item in page.get("Volumes", []):
            volume_id = item["VolumeId"]
            tags = item.get("Tags")
            out.resources.append(Resource(
                id=volume_id,
                arn=_arn(identity, "ec2", region, f"volume/{volume_id}"),
                name=_name_tag(tags),
                service="EBS",
                resource_type="volume",
                region=region,
                state=item.get("State"),
                size=f"{item['Size']} GiB" if item.get("Size") is not None else None,
                created_at=_iso(item.get("CreateTime")),
                tags=_tag_dict(tags),
            ))
            if item.get("State") == "available":
                out.findings.append(InventoryFinding(
                    id=f"unattached-volume:{region}:{volume_id}",
                    resource_id=volume_id,
                    region=region,
                    service="EBS",
                    title="Review unattached EBS volume",
                    detail=f"Unattached {item.get('Size', 0)} GiB volume in {item.get('AvailabilityZone')}.",
                    action="Verify backups and ownership; snapshot if needed, then delete only after approval.",
                    risk="medium",
                ))
    return out


def _collect_snapshots(ctx: _Context, ec2: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, ec2, "describe_snapshots", OwnerIds=["self"]):
        for item in page.get("Snapshots", []):
            snapshot_id = item["SnapshotId"]
            tags = item.get("Tags")
            out.resources.append(Resource(
                id=snapshot_id,
                arn=_arn(identity, "ec2", region, f"snapshot/{snapshot_id}", account=False),
                name=_name_tag(tags),
                service="EBS",
                resource_type="snapshot",
                region=region,
                state=item.get("State"),
                size=f"{item['VolumeSize']} GiB" if item.get("VolumeSize") is not None else None,
                created_at=_iso(item.get("StartTime")),
                tags=_tag_dict(tags),
            ))
    return out


def _collect_addresses(ctx: _Context, ec2: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    ctx.check()
    for item in ec2.describe_addresses().get("Addresses", []):
        address_id = item.get("AllocationId") or item.get("PublicIp") or "elastic-ip"
        tags = item.get("Tags")
        associated = bool(item.get("AssociationId"))
        out.resources.append(Resource(
            id=address_id,
            arn=_arn(identity, "ec2", region, f"elastic-ip/{address_id}") if item.get("AllocationId") else None,
            name=_name_tag(tags),
            service="EC2",
            resource_type="elastic-ip",
            region=region,
            state="associated" if associated else "unassociated",
            tags=_tag_dict(tags),
        ))
        if not associated:
            out.findings.append(InventoryFinding(
                id=f"unassociated-eip:{region}:{address_id}",
                resource_id=address_id,
                region=region,
                service="EC2 / Elastic IP",
                title="Review unassociated Elastic IP",
                detail="This Elastic IP is not associated with an instance or network interface.",
                action="Release it if it is not reserved for a planned workload.",
                risk="low",
            ))
    return out


def _collect_nat_gateways(ctx: _Context, ec2: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, ec2, "describe_nat_gateways"):
        for item in page.get("NatGateways", []):
            tags = item.get("Tags")
            out.resources.append(Resource(
                id=item["NatGatewayId"],
                arn=_arn(identity, "ec2", region, f"natgateway/{item['NatGatewayId']}"),
                name=_name_tag(tags),
                service="VPC",
                resource_type="nat-gateway",
                region=region,
                state=item.get("State"),
                size=item.get("ConnectivityType"),
                created_at=_iso(item.get("CreateTime")),
                tags=_tag_dict(tags),
            ))
    return out


def _collect_elbv2(ctx: _Context, elbv2: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, elbv2, "describe_load_balancers"):
        for item in page.get("LoadBalancers", []):
            kind = item.get("Type") or "load-balancer"
            out.resources.append(Resource(
                id=item["LoadBalancerName"],
                arn=item.get("LoadBalancerArn"),
                service="ELB",
                resource_type=f"{kind}-load-balancer",
                region=region,
                state=(item.get("State") or {}).get("Code"),
                size=item.get("Type"),
                created_at=_iso(item.get("CreatedTime")),
            ))
    return out


def _collect_classic_elb(ctx: _Context, elb: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, elb, "describe_load_balancers"):
        for item in page.get("LoadBalancerDescriptions", []):
            name = item["LoadBalancerName"]
            out.resources.append(Resource(
                id=name,
                arn=_arn(identity, "elasticloadbalancing", region, f"loadbalancer/{name}"),
                service="ELB",
                resource_type="classic-load-balancer",
                region=region,
                created_at=_iso(item.get("CreatedTime")),
            ))
    return out


def _collect_rds(ctx: _Context, rds: Any, region: str, identity: _Identity) -> _Collected:
    # RDS is inventory only: no per-instance finding is raised.
    out = _Collected()
    for page in _pages(ctx, rds, "describe_db_instances"):
        for item in page.get("DBInstances", []):
            tags = item.get("TagList")
            engine_class = " ".join(part for part in (item.get("Engine"), item.get("DBInstanceClass")) if part)
            out.resources.append(Resource(
                id=item["DBInstanceIdentifier"],
                arn=item.get("DBInstanceArn"),
                name=_name_tag(tags),
                service="RDS",
                resource_type="db-instance",
                region=region,
                state=item.get("DBInstanceStatus"),
                size=engine_class or None,
                created_at=_iso(item.get("InstanceCreateTime")),
                tags=_tag_dict(tags),
            ))
    return out


def _collect_lambda(ctx: _Context, client: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    for page in _pages(ctx, client, "list_functions"):
        for item in page.get("Functions", []):
            runtime = item.get("Runtime") or item.get("PackageType")
            memory = f"{item['MemorySize']} MB" if item.get("MemorySize") is not None else None
            out.resources.append(Resource(
                id=item["FunctionName"],
                arn=item.get("FunctionArn"),
                service="Lambda",
                resource_type="function",
                region=region,
                state=item.get("State"),
                size=" ".join(part for part in (runtime, memory) if part) or None,
            ))
    return out


def _collect_eks(ctx: _Context, eks: Any, region: str, identity: _Identity) -> _Collected:
    out = _Collected()
    names: list[str] = []
    for page in _pages(ctx, eks, "list_clusters"):
        names.extend(page.get("clusters", []))
    for name in names:
        ctx.check()
        try:
            cluster = eks.describe_cluster(name=name).get("cluster", {})
        except (ClientError, BotoCoreError) as exc:
            # Keep the cluster as a bare entry and remember the failure.
            out.partial_error = out.partial_error or exc
            out.resources.append(Resource(id=name, service="EKS", resource_type="cluster", region=region))
            continue
        out.resources.append(Resource(
            id=name,
            arn=cluster.get("arn"),
            name=name,
            service="EKS",
            resource_type="cluster",
            region=region,
            state=cluster.get("status"),
            size=f"Kubernetes {cluster['version']}" if cluster.get("version") else None,
            created_at=_iso(cluster.get("createdAt")),
            tags=_tag_dict(cluster.get("tags")),
        ))
    return out


def _collect_cpu_findings(ctx: _Context, cloudwatch: Any, region: str, running: list[Resource], now: datetime) -> _Collected:
    """Low-CPU findings from batched get_metric_data (up to 500 queries per call).

    Same rule as the earlier per-instance code: at least 24 hourly datapoints over the last 7 days
    and an average below 5 percent.
    """
    out = _Collected()
    start = now - timedelta(days=CPU_WINDOW_DAYS)
    for batch in _chunks(running, METRIC_QUERIES_PER_CALL):
        ctx.check()
        queries = [
            {
                "Id": f"m{index}",
                "MetricStat": {
                    "Metric": {
                        "Namespace": "AWS/EC2",
                        "MetricName": "CPUUtilization",
                        "Dimensions": [{"Name": "InstanceId", "Value": instance.id}],
                    },
                    "Period": 3600,
                    "Stat": "Average",
                },
                "ReturnData": True,
            }
            for index, instance in enumerate(batch)
        ]
        values: dict[str, list[float]] = defaultdict(list)
        for page in _pages(ctx, cloudwatch, "get_metric_data", MetricDataQueries=queries, StartTime=start, EndTime=now):
            for result in page.get("MetricDataResults", []):
                values[result["Id"]].extend(result.get("Values", []))
        for index, instance in enumerate(batch):
            points = values.get(f"m{index}", [])
            if len(points) >= CPU_MIN_DATAPOINTS and sum(points) / len(points) < CPU_THRESHOLD_PERCENT:
                out.findings.append(InventoryFinding(
                    id=f"low-cpu:{region}:{instance.id}",
                    resource_id=instance.id,
                    region=region,
                    service="EC2",
                    title="Review low-CPU instance",
                    detail=f"{instance.name or instance.id} averaged under {CPU_THRESHOLD_PERCENT}% CPU across available hourly datapoints in the last {CPU_WINDOW_DAYS} days.",
                    action="Check memory, network, disk, and business schedules before downsizing or scheduling stop.",
                    risk="medium",
                ))
    return out


# ---------------------------------------------------------------------------
# Region worker
# ---------------------------------------------------------------------------

class _RegionState:
    """Results of one region, committed per service so a deadline can keep what finished."""

    def __init__(self, region: str):
        self.region = region
        self.lock = threading.Lock()
        self.closed = False
        self.statuses: dict[str, ScanStatus] = {}
        self.resources: list[Resource] = []
        self.findings: list[InventoryFinding] = []

    def commit(self, service: str, status: str, code: str | None = None, collected: _Collected | None = None, reason: str | None = None) -> None:
        with self.lock:
            if self.closed:
                return
            self.statuses[service] = ScanStatus(region=self.region, service=service, status=status, error_code=code, reason=reason)
            if collected is not None:
                self.resources.extend(collected.resources)
                self.findings.extend(collected.findings)

    def close(self) -> None:
        with self.lock:
            self.closed = True


def _run_collector(state: _RegionState, service: str, collector: Callable[[], _Collected]) -> _Collected | None:
    try:
        collected = collector()
    except _DeadlineExceeded:
        state.commit(service, "timeout")
        return None
    except (ClientError, BotoCoreError) as exc:
        _log_failure(state.region, service, exc)
        state.commit(service, classify(exc), error_code(exc))
        return None
    except Exception as exc:  # one collector must never stop the others
        _log_failure(state.region, service, exc)
        state.commit(service, "error", type(exc).__name__)
        return None
    if collected.partial_error is not None:
        _log_failure(state.region, service, collected.partial_error)
        state.commit(service, classify(collected.partial_error), error_code(collected.partial_error), collected)
    else:
        state.commit(service, "scanned", None, collected)
    return collected


def _scan_region(region: str, creds: AwsCredentials, factory: SessionFactory, ctx: _Context, state: _RegionState, identity: _Identity, now: datetime) -> None:
    try:
        session = factory(creds)  # this worker's own session
    except Exception as exc:
        _log_failure(region, "session", exc)
        for service in REGION_SERVICES:
            state.commit(service, "error", type(exc).__name__)
        return

    clients: dict[str, Any] = {}

    def client(name: str) -> Any:
        if name not in clients:
            clients[name] = session.client(name, region_name=region, config=CLIENT_CONFIG)
        return clients[name]

    instances = _run_collector(state, "EC2 instances", lambda: _collect_instances(ctx, client("ec2"), region, identity))
    _run_collector(state, "EBS volumes", lambda: _collect_volumes(ctx, client("ec2"), region, identity))
    _run_collector(state, "EBS snapshots", lambda: _collect_snapshots(ctx, client("ec2"), region, identity))
    _run_collector(state, "Elastic IPs", lambda: _collect_addresses(ctx, client("ec2"), region, identity))
    _run_collector(state, "NAT gateways", lambda: _collect_nat_gateways(ctx, client("ec2"), region, identity))
    _run_collector(state, "ELBv2", lambda: _collect_elbv2(ctx, client("elbv2"), region, identity))
    _run_collector(state, "ELB classic", lambda: _collect_classic_elb(ctx, client("elb"), region, identity))
    _run_collector(state, "RDS", lambda: _collect_rds(ctx, client("rds"), region, identity))
    _run_collector(state, "Lambda", lambda: _collect_lambda(ctx, client("lambda"), region, identity))
    _run_collector(state, "EKS", lambda: _collect_eks(ctx, client("eks"), region, identity))

    if instances is None:
        state.commit("CloudWatch", "skipped", reason="EC2 instances unavailable")
        return
    running = [item for item in instances.resources if item.state == "running"]
    if not running:
        state.commit("CloudWatch", "scanned")
        return
    _run_collector(state, "CloudWatch", lambda: _collect_cpu_findings(ctx, client("cloudwatch"), region, running, now))


# ---------------------------------------------------------------------------
# Global work: S3 and Cost Explorer
# ---------------------------------------------------------------------------

def _bucket_region(location: str | None) -> str:
    if not location:
        return "us-east-1"
    if location == "EU":
        return "eu-west-1"
    return location


def _collect_s3(ctx: _Context, s3: Any, identity: _Identity) -> _Collected:
    """list_buckets once, then get_bucket_location per bucket. Bucket contents are never read."""
    out = _Collected()
    ctx.check()
    for bucket in s3.list_buckets().get("Buckets", []):
        ctx.check()
        name = bucket["Name"]
        region = "unknown"
        try:
            region = _bucket_region(s3.get_bucket_location(Bucket=name).get("LocationConstraint"))
        except (ClientError, BotoCoreError) as exc:
            out.partial_error = out.partial_error or exc
        out.resources.append(Resource(
            id=name,
            arn=f"arn:{identity.partition}:s3:::{name}",
            name=name,
            service="S3",
            resource_type="bucket",
            region=region,
            created_at=_iso(bucket.get("CreationDate")),
        ))
    return out


def _normalise_region(value: str | None) -> str:
    return "global" if value in (None, "", "NoRegion", "global") else value


def _cost_period(today: date) -> tuple[date, date, str | None]:
    """Month to date (UTC), or the previous full month on the 1st (Cost Explorer needs Start < End)."""
    if today.day == 1:
        previous_start = (today - timedelta(days=1)).replace(day=1)
        return previous_start, today, "It is the first day of the month (UTC), so the previous full month is shown."
    return today.replace(day=1), today + timedelta(days=1), None


def _cost_pages(ctx: _Context, ce: Any, **kwargs):
    token = None
    while True:
        ctx.check()
        page = ce.get_cost_and_usage(**kwargs, **({"NextPageToken": token} if token else {}))
        yield page
        token = page.get("NextPageToken")
        if not token:
            return


def _collect_cost(ctx: _Context, ce: Any, today: date) -> CostSummary:
    start, end, note = _cost_period(today)
    period = {"Start": start.isoformat(), "End": end.isoformat()}

    by_service: dict[str, float] = defaultdict(float)
    by_region: dict[str, float] = defaultdict(float)
    currency = ""
    for page in _cost_pages(
        ctx, ce, TimePeriod=period, Granularity="MONTHLY", Metrics=["UnblendedCost"],
        GroupBy=[{"Type": "DIMENSION", "Key": "SERVICE"}, {"Type": "DIMENSION", "Key": "REGION"}],
    ):
        for result in page.get("ResultsByTime", []):
            for group in result.get("Groups", []):
                keys = group.get("Keys", [])
                metric = group.get("Metrics", {}).get("UnblendedCost", {})
                amount = float(metric.get("Amount", "0"))
                currency = currency or metric.get("Unit", "")
                by_service[keys[0] if keys else "Unknown"] += amount
                by_region[_normalise_region(keys[1] if len(keys) > 1 else "")] += amount

    daily: dict[str, float] = defaultdict(float)
    for page in _cost_pages(ctx, ce, TimePeriod=period, Granularity="DAILY", Metrics=["UnblendedCost"]):
        for result in page.get("ResultsByTime", []):
            metric = result.get("Total", {}).get("UnblendedCost", {})
            currency = currency or metric.get("Unit", "")
            daily[result.get("TimePeriod", {}).get("Start", "")] += float(metric.get("Amount", "0"))

    def ranked(values: dict[str, float]) -> list[tuple[str, float]]:
        rows = [(key, round(amount, 2)) for key, amount in values.items() if abs(amount) > 0.000001]
        return sorted(rows, key=lambda row: abs(row[1]), reverse=True)

    services = ranked(by_service)
    return CostSummary(
        currency=currency or "USD",
        period_start=start.isoformat(),
        period_end=end.isoformat(),
        period_note=note,
        total=round(sum(by_service.values()), 2),
        by_service=[AmountByService(service=key, amount=amount) for key, amount in services],
        by_region=[AmountByRegion(region=key, amount=amount) for key, amount in ranked(by_region)],
        # Keep only days inside the reported period, whatever Cost Explorer returned.
        daily=[
            DailyAmount(date=key, amount=round(amount, 2))
            for key, amount in sorted(daily.items())
            if key and period["Start"] <= key < period["End"]
        ],
    )


def _global_s3(creds: AwsCredentials, factory: SessionFactory, ctx: _Context, identity: _Identity) -> tuple[ScanStatus, list[Resource]]:
    try:
        s3 = factory(creds).client("s3", region_name="us-east-1", config=CLIENT_CONFIG)
        collected = _collect_s3(ctx, s3, identity)
    except _DeadlineExceeded:
        return ScanStatus(region="global", service="S3", status="timeout"), []
    except Exception as exc:
        _log_failure("global", "S3", exc)
        code = error_code(exc)
        return ScanStatus(region="global", service="S3", status=classify(exc), error_code=code), []
    if collected.partial_error is not None:
        _log_failure("global", "S3", collected.partial_error)
        return ScanStatus(region="global", service="S3", status=classify(collected.partial_error), error_code=error_code(collected.partial_error)), collected.resources
    return ScanStatus(region="global", service="S3", status="scanned"), collected.resources


def _global_cost(creds: AwsCredentials, factory: SessionFactory, ctx: _Context, today: date) -> tuple[ScanStatus, CostSummary | None]:
    try:
        ce = factory(creds).client("ce", region_name="us-east-1", config=CLIENT_CONFIG)
        cost = _collect_cost(ctx, ce, today)
    except _DeadlineExceeded:
        return ScanStatus(region="global", service="Cost Explorer", status="timeout"), None
    except Exception as exc:
        _log_failure("global", "Cost Explorer", exc)
        return ScanStatus(region="global", service="Cost Explorer", status=classify(exc), error_code=error_code(exc)), None
    return ScanStatus(region="global", service="Cost Explorer", status="scanned"), cost


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------

def _caller_identity(creds: AwsCredentials, factory: SessionFactory) -> _Identity:
    try:
        sts = factory(creds).client("sts", region_name="us-east-1", config=CLIENT_CONFIG)
        response = sts.get_caller_identity()
    except Exception as exc:  # any failure to verify the credentials fails the request
        code = auth_code_for(exc)
        logger.warning(
            "AWS inventory credential check failed: route=%s exception_class=%s auth_code=%s",
            ROUTE, type(exc).__name__, code,
        )
        raise InventoryAuthError(code) from None
    arn = response.get("Arn") or ""
    partition = arn.split(":")[1] if arn.startswith("arn:") and arn.count(":") >= 2 else "aws"
    return _Identity(account_id=str(response.get("Account", "")), partition=partition)


def _enabled_regions(creds: AwsCredentials, factory: SessionFactory) -> tuple[list[str] | None, ScanStatus | None]:
    try:
        ec2 = factory(creds).client("ec2", region_name="us-east-1", config=CLIENT_CONFIG)
        response = ec2.describe_regions(AllRegions=False)
    except Exception as exc:
        _log_failure("global", "Region discovery", exc)
        return None, ScanStatus(region="global", service="Region discovery", status=classify(exc), error_code=error_code(exc))
    return sorted(item["RegionName"] for item in response.get("Regions", [])), None


def run_inventory(
    creds: AwsCredentials,
    regions: str | list[str] = "all",
    *,
    settings: ScanSettings | None = None,
    session_factory: SessionFactory | None = None,
    clock: Callable[[], float] = time.monotonic,
) -> InventoryResponse:
    started = clock()
    settings = settings or ScanSettings.from_env()
    factory = session_factory or _default_session_factory
    now = datetime.now(timezone.utc)
    ctx = _Context(deadline=started + settings.timeout_seconds, clock=clock)

    # 1. Credentials. The only failure that fails the whole request.
    identity = _caller_identity(creds, factory)

    # 2. Regions.
    enabled, discovery_status = _enabled_regions(creds, factory)
    statuses: list[ScanStatus] = [discovery_status] if discovery_status else []
    skipped: list[str] = []
    if regions == "all":
        targets = enabled or []
    elif enabled is None:
        targets = list(regions)  # cannot check; the regional calls report not_enabled themselves
    else:
        targets = [code for code in regions if code in enabled]
        skipped = [code for code in regions if code not in enabled]
    for code in skipped:
        statuses.append(ScanStatus(region=code, service="All services", status="skipped", reason="not enabled"))

    # 3. Scan regions in parallel; S3 and Cost Explorer run beside them.
    states = {region: _RegionState(region) for region in targets}
    region_pool = ThreadPoolExecutor(max_workers=settings.max_workers, thread_name_prefix="aws-region")
    global_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="aws-global")
    try:
        region_futures = {
            region: region_pool.submit(_scan_region, region, creds, factory, ctx, states[region], identity, now)
            for region in targets
        }
        futures = list(region_futures.values())
        s3_future = global_pool.submit(_global_s3, creds, factory, ctx, identity)
        cost_future = global_pool.submit(_global_cost, creds, factory, ctx, now.date())
        wait(futures + [s3_future, cost_future], timeout=max(0.0, ctx.deadline - clock()))
    finally:
        # Do not wait for threads that are still inside an AWS call. They stop at the next page
        # boundary because the deadline has passed, and their late results are ignored.
        region_pool.shutdown(wait=False, cancel_futures=True)
        global_pool.shutdown(wait=False, cancel_futures=True)

    resources: list[Resource] = []
    findings: list[InventoryFinding] = []
    for region in targets:
        state = states[region]
        state.close()
        future = region_futures[region]
        crashed = future.done() and not future.cancelled() and future.exception() is not None
        for service in REGION_SERVICES:
            missing = ScanStatus(region=region, service=service, status="error" if crashed else "timeout")
            statuses.append(state.statuses.get(service) or missing)
        resources.extend(state.resources)
        findings.extend(state.findings)

    if s3_future.done() and not s3_future.exception():
        s3_status, s3_resources = s3_future.result()
        resources.extend(s3_resources)
    else:
        s3_status = ScanStatus(region="global", service="S3", status="timeout" if not s3_future.done() else "error",
                               error_code=None if not s3_future.done() else type(s3_future.exception()).__name__)
    statuses.append(s3_status)

    cost: CostSummary | None = None
    if cost_future.done() and not cost_future.exception():
        cost_status, cost = cost_future.result()
    else:
        cost_status = ScanStatus(region="global", service="Cost Explorer", status="timeout" if not cost_future.done() else "error",
                                 error_code=None if not cost_future.done() else type(cost_future.exception()).__name__)
    statuses.append(cost_status)

    # 4. Limit, link findings to resources, build the response.
    resources.sort(key=lambda item: (item.region, item.service, item.resource_type, item.id))
    truncated = len(resources) > settings.max_resources
    if truncated:
        resources = resources[:settings.max_resources]
    findings.sort(key=lambda item: (item.region, item.id))
    index = {(item.region, item.id): item for item in resources}
    for finding in findings:
        target = index.get((finding.region, finding.resource_id))
        if target is not None:
            target.finding_ids.append(finding.id)

    return InventoryResponse(
        account_id=identity.account_id,
        scanned_at=now.isoformat().replace("+00:00", "Z"),
        regions_requested=regions,
        regions_scanned=list(targets),
        resources=resources,
        findings=findings,
        cost=cost,
        scan_status=statuses,
        truncated=truncated,
        duration_ms=int((clock() - started) * 1000),
    )
