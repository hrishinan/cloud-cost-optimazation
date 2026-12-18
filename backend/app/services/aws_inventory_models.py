"""Request and response models for POST /api/cloud/aws/inventory."""
from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

# Region codes such as us-east-1, ap-south-1, us-gov-west-1. ASCII only, whole string must match.
REGION_PATTERN = re.compile(r"^[a-z]{2}(-[a-z]+)+-\d$", re.ASCII)
MAX_REQUESTED_REGIONS = 30

ScanStatusValue = Literal["scanned", "access_denied", "not_enabled", "skipped", "timeout", "error"]


class AWSInventoryRequest(BaseModel):
    access_key_id: str = Field(min_length=16)
    secret_access_key: str = Field(min_length=16)
    # Required by AWS for temporary credentials (access key IDs starting with "ASIA").
    session_token: str | None = None
    # "all" scans every enabled region. A list scans only the listed regions that are enabled.
    regions: Literal["all"] | list[str] = "all"

    @field_validator("regions")
    @classmethod
    def check_regions(cls, value):
        if value == "all":
            return value
        # The message is generic on purpose: the app's 422 handler never echoes the input.
        if not value or len(value) > MAX_REQUESTED_REGIONS:
            raise ValueError("invalid regions")
        for code in value:
            if not isinstance(code, str) or REGION_PATTERN.fullmatch(code) is None:
                raise ValueError("invalid regions")
        return list(dict.fromkeys(value))


class Resource(BaseModel):
    id: str
    arn: str | None = None
    name: str | None = None
    service: str
    resource_type: str
    # An AWS region code, "global" only for truly global resources, or "unknown" when an S3
    # bucket's location could not be read.
    region: str
    state: str | None = None
    # Short text: instance type, "100 GiB", engine + class, ...
    size: str | None = None
    created_at: str | None = None
    tags: dict[str, str] = Field(default_factory=dict)
    finding_ids: list[str] = Field(default_factory=list)


class InventoryFinding(BaseModel):
    id: str
    resource_id: str
    region: str
    service: str
    title: str
    detail: str
    action: str
    risk: str
    estimated_monthly_saving: float | None = None


class AmountByService(BaseModel):
    service: str
    amount: float


class AmountByRegion(BaseModel):
    region: str
    amount: float


class DailyAmount(BaseModel):
    date: str
    amount: float


class CostSummary(BaseModel):
    currency: str
    period_start: str
    # Exclusive end date, as Cost Explorer uses it.
    period_end: str
    period_note: str | None = None
    total: float
    by_service: list[AmountByService]
    by_region: list[AmountByRegion]
    daily: list[DailyAmount]


class ScanStatus(BaseModel):
    region: str
    service: str
    status: ScanStatusValue
    # The AWS error code only (for example "AccessDeniedException"). Never an error message.
    error_code: str | None = None
    reason: str | None = None


class InventoryResponse(BaseModel):
    account_id: str
    scanned_at: str
    # "all", or the list that was requested.
    regions_requested: str | list[str]
    # Regions that were attempted (enabled and not skipped). See scan_status for each outcome.
    regions_scanned: list[str]
    resources: list[Resource]
    findings: list[InventoryFinding]
    cost: CostSummary | None
    scan_status: list[ScanStatus]
    truncated: bool
    duration_ms: int
