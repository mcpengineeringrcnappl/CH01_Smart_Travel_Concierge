import logging
import os
import secrets
import psycopg
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, Request
from fastapi.security import APIKeyCookie
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from .mcp_adapter import MCPAdapter, PROTOCOL
from .contracts import (ApprovalOut, CapabilitiesOut, CapabilityStatusOut, DecisionOut, ErrorOut,
                        HealthOut, HistoryOut, IdentitiesOut, PolicyOut, RequestOut, StatusOut,
                        TripProfileOut, UserOut, WorkspacesOut)
from .models import ApprovalInput, CapabilityUpdate, DecisionInput, FeedbackInput, LoginInput, PlanInput
from .store import AppError, CAPABILITIES, Store, USERS, WORKSPACES, authorize, now
from .telemetry import Telemetry

LOGGER = logging.getLogger("travel.api")
COOKIE = "wayfarer_session"
ORIGINS = {f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 8001)}


def create_app(database_url: str | None = None):
    store = Store(database_url or os.environ.get("DATABASE_URL", "postgresql://wayfarer@localhost/wayfarer"))
    adapter = MCPAdapter(store)
    telemetry = Telemetry()
    adapter.telemetry = telemetry
    sessions: dict[str, tuple[str, float]] = {}

    @asynccontextmanager
    async def lifespan(_app):
        store.initialize()
        yield
        sessions.clear()
        telemetry.close()

    def write_header(x_requested_with: str = Header(default="wayfarer", description="Required on writes. Use the literal value wayfarer.")):
        return x_requested_with

    app = FastAPI(
        title="Wayfarer Lite · Smart Travel Concierge", version="2.0.0", lifespan=lifespan,
        description="Chapter 1 learning sandbox. Real MCP SDK, synthetic providers, PostgreSQL. "
                    "Start with POST /api/v1/session; Swagger keeps the HttpOnly cookie. "
                    "All writes require X-Requested-With: wayfarer. No bookings, payments or external LLM.",
        dependencies=[Depends(write_header)],
        responses={code: {"model": ErrorOut, "description": description} for code, description in {
            401: "Demo session required", 403: "Origin, role or workspace denied",
            404: "Record unavailable in this scope", 409: "Policy, approval or idempotency conflict",
            422: "Input validation failed", 502: "Provider contract or protocol mismatch",
            503: "PostgreSQL or MCP dependency unavailable; inspect history before retrying",
        }.items()},
    )
    app.state.store = store
    app.state.adapter = adapter

    @app.middleware("http")
    async def trace_and_origin(request: Request, call_next):
        request.state.trace = uuid.uuid4().hex
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            if request.headers.get("origin") not in ORIGINS and request.headers.get("origin") is not None:
                return safe_error(AppError("permission_denied", "Unapproved request origin.", 403), request)
            if request.headers.get("x-requested-with") != "wayfarer":
                return safe_error(AppError("permission_denied", "Missing same-origin application header.", 403), request)
        started = time.monotonic()
        with telemetry.tracer.start_as_current_span(f"{request.method} HTTP") as span:
            request.state.trace = f"{span.get_span_context().trace_id:032x}"
            response = await call_next(request)
            route = getattr(request.scope.get("route"), "path", "unmatched")
            attributes = {"http.request.method": request.method, "http.route": route, "http.response.status_code": response.status_code}
            span.set_attributes(attributes)
            telemetry.requests.add(1, attributes)
            telemetry.latency.record((time.monotonic() - started) * 1000, attributes)
        response.headers["X-Correlation-ID"] = request.state.trace
        response.headers["Cache-Control"] = "no-store"
        LOGGER.info("api_request method=%s route=%s status=%s duration_ms=%s trace=%s",
                    request.method, request.url.path, response.status_code, round((time.monotonic()-started)*1000), request.state.trace)
        return response

    def safe_error(error, request):
        LOGGER.warning("api_error category=%s status=%s trace=%s", error.category, error.status, request.state.trace)
        return JSONResponse({"error": {"category": error.category, "message": error.message,
                                      "retryable": error.retryable, "correlation_id": request.state.trace}},
                            status_code=error.status, headers={"X-Correlation-ID": request.state.trace, "Cache-Control": "no-store"})

    @app.exception_handler(AppError)
    async def app_error(request, error):
        return safe_error(error, request)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, _error):
        return safe_error(AppError("validation", "Check the required fields, route, dates and budget.", 422), request)

    @app.exception_handler(psycopg.Error)
    async def database_error(request, error):
        LOGGER.error("storage_error error_class=%s trace=%s", type(error).__name__, request.state.trace)
        return safe_error(AppError("storage_unavailable", "PostgreSQL is unavailable. Inspect history before retrying a write.", 503, True), request)

    session_cookie = APIKeyCookie(name=COOKIE, auto_error=False)

    def principal(request: Request, token: str | None = Depends(session_cookie)):
        session = sessions.get(token) if token else None
        if session is None or session[1] < time.monotonic():
            if token:
                sessions.pop(token, None)
            raise AppError("authentication_required", "Choose a demo identity to continue.", 401)
        return session[0]

    @app.get("/api/v1/demo-identities", response_model=IdentitiesOut, tags=["Identity"], summary="List synthetic demo identities")
    async def identities():
        return {"identities": list(USERS.values()), "mode": "Local synthetic demo identities, not production authentication"}

    @app.post("/api/v1/session", response_model=UserOut, tags=["Identity"], summary="Select a synthetic identity", description="Issues a four-hour HttpOnly SameSite cookie. Demo-only identity selection, not production authentication.")
    async def login(body: LoginInput, request: Request):
        previous = request.cookies.get(COOKIE)
        if previous:
            sessions.pop(previous, None)
        token = secrets.token_urlsafe(32)
        sessions[token] = (body.identity, time.monotonic() + 14400)
        response = JSONResponse(USERS[body.identity])
        response.set_cookie(COOKIE, token, httponly=True, samesite="strict", max_age=14400, secure=False)
        return response

    @app.delete("/api/v1/session", response_model=StatusOut, tags=["Identity"], summary="Invalidate the current session")
    async def logout(request: Request):
        sessions.pop(request.cookies.get(COOKIE), None)
        response = JSONResponse({"status": "signed_out"})
        response.delete_cookie(COOKIE)
        return response

    @app.get("/api/v1/session", response_model=UserOut, tags=["Identity"], summary="Read the current identity")
    async def whoami(actor=Depends(principal)):
        return USERS[actor]

    @app.get("/api/v1/workspaces", response_model=WorkspacesOut, tags=["Workspace"], summary="List authorized trip workspaces")
    async def workspaces(actor=Depends(principal)):
        return {"workspaces": [WORKSPACES[w] for w in USERS[actor]["workspaces"]]}

    @app.get("/api/v1/capabilities", response_model=CapabilitiesOut, tags=["MCP"], summary="Discover approved MCP tools, resources and prompts", description="Uses real SDK discovery against travel_mcp and reference_mcp. Disabled capabilities are hidden.")
    async def capabilities(request: Request, workspace_id: str, actor=Depends(principal)):
        authorize(actor, workspace_id)
        return {"capabilities": await adapter.catalogue(actor, workspace_id, request.state.trace)}

    @app.get("/api/v1/resources/{name}", response_model=TripProfileOut | PolicyOut, tags=["MCP"], summary="Read a scoped MCP resource", description="Allowed names: trip_profile and policy_resource. Includes synthetic source and freshness metadata.")
    async def resource(name: str, request: Request, workspace_id: str, actor=Depends(principal)):
        authorize(actor, workspace_id)
        if name not in ("trip_profile", "policy_resource"):
            raise AppError("not_found", "Resource is not in the approved catalogue.", 404)
        return await adapter.resource(actor, workspace_id, name, WORKSPACES[workspace_id]["trip_id"], request.state.trace)

    @app.post("/api/v1/requests", response_model=RequestOut, tags=["Planning"], summary="Generate three synthetic itinerary options", description="Read-only deterministic planning via five MCP tools and a governed prompt. Reuse an Idempotency-Key only with the identical payload. Does not interpret free text using an LLM.")
    async def plan(body: PlanInput, request: Request, idempotency_key: str = Header(min_length=8, max_length=100), actor=Depends(principal)):
        key = idempotency_key
        request_id, fresh = store.create_request(actor, body.model_dump(mode="json"), key, request.state.trace)
        if fresh:
            try:
                result = await adapter.plan(actor, body, request_id, request.state.trace)
                store.finish_request(request_id, result=result.model_dump(mode="json"))
                store.audit(actor, body.workspace_id, "plan_trip", request_id, "completed", request.state.trace)
            except AppError as error:
                store.finish_request(request_id, error={"category": error.category, "message": error.message, "retryable": error.retryable})
                store.audit(actor, body.workspace_id, "plan_trip", request_id, "failed", request.state.trace)
                raise
            except ValidationError as error:
                failure = AppError("provider_contract", "The provider output did not match the declared contract.", 502)
                store.finish_request(request_id, error={"category": failure.category, "message": failure.message, "retryable": False})
                LOGGER.error("provider_schema_failure trace=%s", request.state.trace)
                raise failure from error
        return store.request_record(actor, body.workspace_id, request_id)

    @app.get("/api/v1/requests/{request_id}", response_model=RequestOut, tags=["Planning"], summary="Read a request with MCP invocation evidence")
    async def detail(request_id: str, workspace_id: str, actor=Depends(principal)):
        result = store.request_record(actor, workspace_id, request_id)
        with store.connect() as db:
            result["invocations"] = [dict(r) for r in db.execute("SELECT provider,method,protocol,duration_ms,outcome,correlation_id FROM invocations WHERE request_id=%s AND actor=%s AND workspace=%s ORDER BY id", (request_id, actor, workspace_id))]
        return result

    @app.get("/api/v1/history", response_model=HistoryOut, tags=["History"], summary="Read actor-scoped history, drafts and audit", description="Returns the latest 50 rows per collection, scoped to both actor and workspace. Administrators do not inherit another traveler's history.")
    async def history(workspace_id: str, actor=Depends(principal)):
        authorize(actor, workspace_id)
        with store.connect() as db:
            rows = db.execute("SELECT id,status,created_at,correlation_id FROM requests WHERE actor=%s AND workspace=%s ORDER BY created_at DESC LIMIT 50", (actor, workspace_id))
            records = [dict(r) for r in rows]
            audit = [dict(r) for r in db.execute("SELECT action,resource,outcome,correlation_id,created_at FROM audit WHERE actor=%s AND workspace=%s ORDER BY id DESC LIMIT 50", (actor, workspace_id))]
            drafts = [dict(r) for r in db.execute("SELECT id,approval_id,created_at FROM drafts WHERE actor=%s AND workspace=%s ORDER BY created_at DESC LIMIT 50", (actor, workspace_id))]
        return {"requests": records, "audit": audit, "drafts": drafts}

    @app.post("/api/v1/requests/{request_id}/preview", response_model=ApprovalOut, tags=["Approval"], summary="Preview an exact option for independent approval", description="Creates an actor/workspace/option-bound approval valid for ten minutes. Does not save a draft. Above-budget options are rejected.")
    async def preview(request_id: str, body: ApprovalInput, request: Request, actor=Depends(principal)):
        row = store.preview(actor, body.workspace_id, request_id, body.option_id, request.state.trace)
        import json
        return {key: value for key, value in {**row, "option": json.loads(row["option_json"]),
                "explanation": "Confirm a local draft only. No provider reservation, payment or booking will occur."}.items() if key != "option_json"}

    @app.post("/api/v1/approvals/{approval_id}/decision", response_model=DecisionOut, tags=["Approval"], summary="Confirm or reject the approved local draft", description="Approve executes the write tool only after a persisted decision. PostgreSQL row locks and a unique approval constraint prevent duplicates. Reject saves no draft.")
    async def decision(approval_id: str, body: DecisionInput, request: Request, actor=Depends(principal)):
        row = store.decision(actor, approval_id, body.decision, request.state.trace)
        if body.decision == "reject":
            return {"status": "rejected"}
        return await adapter.save(actor, row["workspace"], row["request_id"], approval_id, request.state.trace)

    @app.post("/api/v1/requests/{request_id}/feedback", response_model=StatusOut, tags=["Feedback"], summary="Rate or flag a plan", description="Incorrect or unsafe flags require a non-empty reason; feedback is restricted to the request owner.")
    async def feedback(request_id: str, body: FeedbackInput, actor=Depends(principal)):
        store.request_record(actor, body.workspace_id, request_id)
        with store.connect() as db:
            db.execute("INSERT INTO feedback(request_id,actor,workspace,rating,reason,created_at) VALUES(%s,%s,%s,%s,%s,%s)",
                       (request_id, actor, body.workspace_id, body.rating, body.reason, now()))
        return {"status": "recorded"}

    @app.get("/api/v1/admin/capabilities", response_model=CapabilitiesOut, tags=["Administration"], summary="Discover all workspace capabilities including disabled entries")
    async def admin_catalogue(request: Request, workspace_id: str, actor=Depends(principal)):
        authorize(actor, workspace_id)
        if USERS[actor]["role"] != "admin":
            raise AppError("permission_denied", "Administration requires an administrator identity.", 403)
        return {"capabilities": await adapter.catalogue(actor, workspace_id, request.state.trace, True)}

    @app.patch("/api/v1/admin/capabilities/{name}", response_model=CapabilityStatusOut, tags=["Administration"], summary="Enable or disable a workspace capability", description="Administrator only. Policy is enforced at the host and again inside each MCP server; hiding UI controls is not authorization.")
    async def update_capability(name: str, body: CapabilityUpdate, request: Request, actor=Depends(principal)):
        authorize(actor, body.workspace_id)
        if USERS[actor]["role"] != "admin":
            raise AppError("permission_denied", "Administration requires an administrator identity.", 403)
        if name not in CAPABILITIES:
            raise AppError("not_found", "Capability not registered.", 404)
        with store.connect() as db:
            db.execute("UPDATE capabilities SET enabled=%s WHERE workspace=%s AND name=%s", (body.enabled, body.workspace_id, name))
            store._write_audit(db, actor, body.workspace_id, "capability_policy", name, "enabled" if body.enabled else "disabled", request.state.trace)
        return {"status": "updated", "enabled": body.enabled}

    @app.get("/api/v1/health", response_model=HealthOut, tags=["Operations"], summary="Check PostgreSQL readiness and protocol baseline")
    async def health():
        with store.connect() as db:
            db.execute("SELECT 1").fetchone()
            requests = db.execute("SELECT count(*) AS total FROM requests").fetchone()["total"]
            calls = db.execute("SELECT count(*) AS total FROM invocations").fetchone()["total"]
        return {"status": "ready", "database": "ready", "database_engine": "PostgreSQL", "mcp_sdk": "2.3.0", "protocol_version": PROTOCOL,
                "providers": ["travel", "reference"], "requests_total": requests, "tool_calls_total": calls,
                "mode": "synthetic-local-demo"}

    @app.get("/api/v1/telemetry", response_model=dict, tags=["Operations"], summary="Read OpenTelemetry SDK metrics", description="Administrator-only runtime HTTP latency histograms and HTTP/MCP counters. Contains no request bodies. In-memory metrics reset on restart; configure an exporter for production.")
    async def metrics(actor=Depends(principal)):
        if USERS[actor]["role"] != "admin":
            raise AppError("permission_denied", "Telemetry requires an administrator identity.", 403)
        return telemetry.snapshot()

    return app


app = create_app()
