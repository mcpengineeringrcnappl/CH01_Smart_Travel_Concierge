from typing import Literal

from pydantic import Field, JsonValue

from .models import Contract, Itinerary, PlanFields, PlanResult, Policy, Source


class UserOut(Contract):
    id: str
    name: str
    role: Literal["traveler", "admin"]
    workspaces: list[str]


class IdentitiesOut(Contract):
    identities: list[UserOut]
    mode: str


class WorkspaceOut(Contract):
    id: str
    name: str
    trip_id: str
    cities: list[str]


class WorkspacesOut(Contract):
    workspaces: list[WorkspaceOut]


class Failure(Contract):
    category: str
    message: str
    retryable: bool


class ErrorDetail(Failure):
    correlation_id: str


class ErrorOut(Contract):
    error: ErrorDetail


class StatusOut(Contract):
    status: str


class CapabilityOut(Contract):
    name: str
    kind: Literal["tool", "resource", "prompt"]
    description: str
    input_schema: dict[str, JsonValue]
    uri: str | None
    provider: str
    owner: str
    enabled: bool
    approved: bool
    side_effect: bool
    protocol_version: str


class CapabilitiesOut(Contract):
    capabilities: list[CapabilityOut]


class TripProfileOut(Contract):
    trip_id: str
    workspace_id: str
    cities: list[str]
    classification: str
    source: Source


class PolicyOut(Contract):
    policy: Policy
    source: Source


class InvocationOut(Contract):
    provider: str
    method: str
    protocol: str
    duration_ms: int
    outcome: str
    correlation_id: str


class RequestSummary(Contract):
    id: str
    status: Literal["processing", "completed", "failed"]
    created_at: str
    correlation_id: str


class RequestOut(RequestSummary):
    actor: str
    workspace: str
    payload: PlanFields
    result: PlanResult | None
    error: Failure | None
    invocations: list[InvocationOut] = Field(default_factory=list)


class AuditOut(Contract):
    action: str
    resource: str
    outcome: str
    correlation_id: str
    created_at: str


class DraftOut(Contract):
    id: str
    approval_id: str
    created_at: str


class HistoryOut(Contract):
    requests: list[RequestSummary]
    audit: list[AuditOut]
    drafts: list[DraftOut]


class ApprovalOut(Contract):
    id: str
    request_id: str
    actor: str
    workspace: str
    status: str
    created_at: str
    expires_at: str
    option: Itinerary
    explanation: str


class DecisionOut(StatusOut):
    draft_id: str | None = None
    duplicate_protected: bool = False


class CapabilityStatusOut(StatusOut):
    enabled: bool


class HealthOut(StatusOut):
    database: str
    database_engine: Literal["PostgreSQL"]
    mcp_sdk: str
    protocol_version: str
    providers: list[str]
    requests_total: int
    tool_calls_total: int
    mode: str
