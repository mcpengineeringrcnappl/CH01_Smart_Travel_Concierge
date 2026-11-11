import asyncio
import psycopg
import time
import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from mcp import Client

from app.api import create_app
from app.domain import TravelDomain
from app.mcp_adapter import MCPAdapter, PROTOCOL
from app.travel_mcp import build_server
from app.models import PlanInput
from app.store import AppError, Store

HEADERS = {"X-Requested-With": "wayfarer"}


def payload(workspace="europe"):
    return {
        "workspace_id": workspace, "trip_id": f"trip-{workspace}",
        "cities": ["Lisbon", "Porto", "Madrid"] if workspace == "europe" else ["Singapore", "Penang", "Bangkok"],
        "start_date": str(date.today() + timedelta(days=14)),
        "end_date": str(date.today() + timedelta(days=19)),
        "budget": 1800, "travelers": 1, "preference": "balanced", "question": "A relaxed multi-city trip",
    }


@pytest.fixture
def client(database_url):
    with TestClient(create_app(database_url)) as client:
        client.headers.update(HEADERS)
        assert client.post("/api/v1/session", json={"identity": "alice"}).status_code == 200
        yield client


def plan(client, **changes):
    return client.post("/api/v1/requests", json={**payload(), **changes}, headers={"Idempotency-Key": uuid.uuid4().hex})


def test_real_mcp_journey_and_provenance(client):
    capabilities = client.get("/api/v1/capabilities?workspace_id=europe")
    assert capabilities.status_code == 200, capabilities.text
    descriptors = capabilities.json()["capabilities"]
    assert len(descriptors) == 9
    assert {d["kind"] for d in descriptors} == {"tool", "resource", "prompt"}
    assert all(d["protocol_version"] == PROTOCOL for d in descriptors)
    assert next(d for d in descriptors if d["name"] == "save_itinerary_draft")["side_effect"]
    response = plan(client)
    assert response.status_code == 200, response.text
    record = response.json()
    result = record["result"]
    assert record["status"] == "completed"
    assert len(result["itineraries"]) == 3
    assert len(result["destinations"]) == 3
    assert len(result["sources"]) == 5
    assert all(s["synthetic"] and s["updated_at"] for s in result["sources"])
    assert result["template_version"] == "1.0"
    assert result["protocol_version"] == "2026-07-28"
    details = client.get(f"/api/v1/requests/{record['id']}?workspace_id=europe").json()
    assert len(details["invocations"]) == 5
    assert all(call["outcome"] == "completed" and call["protocol"] == PROTOCOL for call in details["invocations"])
    profile = client.get("/api/v1/resources/trip_profile?workspace_id=europe")
    assert profile.status_code == 200 and profile.json()["trip_id"] == "trip-europe"
    policy = client.get("/api/v1/resources/policy_resource?workspace_id=europe")
    assert policy.status_code == 200 and "Nothing" not in policy.text


def test_approval_and_duplicate_protection(client):
    record = plan(client).json()
    body = {"workspace_id": "europe", "option_id": record["result"]["recommended_id"]}
    preview = client.post(f"/api/v1/requests/{record['id']}/preview", json=body)
    assert preview.status_code == 200, preview.text
    approval_id = preview.json()["id"]
    assert client.get("/api/v1/history?workspace_id=europe").json()["drafts"] == []
    result = client.post(f"/api/v1/approvals/{approval_id}/decision", json={"decision": "approve"})
    assert result.status_code == 200, result.text
    duplicate = client.post(f"/api/v1/approvals/{approval_id}/decision", json={"decision": "approve"})
    assert duplicate.status_code == 200
    assert duplicate.json()["duplicate_protected"]
    assert duplicate.json()["draft_id"] == result.json()["draft_id"]
    history = client.get("/api/v1/history?workspace_id=europe").json()
    assert len(history["drafts"]) == 1
    assert any(event["action"] == "approval_decision" for event in history["audit"])


def test_rejection_has_no_side_effect(client):
    record = plan(client).json()
    preview = client.post(f"/api/v1/requests/{record['id']}/preview",
                          json={"workspace_id": "europe", "option_id": record["result"]["recommended_id"]}).json()
    assert client.post(f"/api/v1/approvals/{preview['id']}/decision", json={"decision": "reject"}).status_code == 200
    assert client.post(f"/api/v1/approvals/{preview['id']}/decision", json={"decision": "approve"}).status_code == 409
    assert client.get("/api/v1/history?workspace_id=europe").json()["drafts"] == []


def test_draft_and_audit_commit_atomically(client):
    record = plan(client).json()
    store = client.app.state.store
    preview = store.preview("alice", "europe", record["id"], record["result"]["recommended_id"], "atomic")
    store.decision("alice", preview["id"], "approve", "atomic")
    with store.connect() as db:
        db.execute("""CREATE FUNCTION reject_draft_audit() RETURNS trigger LANGUAGE plpgsql AS $$
                      BEGIN IF NEW.action='save_itinerary_draft' THEN
                      RAISE EXCEPTION 'audit unavailable'; END IF; RETURN NEW; END $$""")
        db.execute("CREATE TRIGGER fail_draft_audit BEFORE INSERT ON audit FOR EACH ROW EXECUTE FUNCTION reject_draft_audit()")
    with pytest.raises(psycopg.errors.RaiseException, match="audit unavailable"):
        store.save_draft("alice", "europe", preview["id"], "atomic")
    with store.connect() as db:
        assert db.execute("SELECT COUNT(*) AS total FROM drafts").fetchone()["total"] == 0
        db.execute("DROP TRIGGER fail_draft_audit ON audit")
    assert store.save_draft("alice", "europe", preview["id"], "atomic")["status"] == "saved"


def test_authorization_is_server_side(client):
    assert client.get("/api/v1/workspaces").json()["workspaces"][0]["id"] == "europe"
    assert client.get("/api/v1/capabilities?workspace_id=asia").status_code == 403
    assert client.get("/api/v1/history?workspace_id=asia").status_code == 403
    assert client.get("/api/v1/admin/capabilities?workspace_id=europe").status_code == 403
    assert plan(client, trip_id="trip-asia").status_code == 403
    foreign = client.post("/api/v1/requests", json=payload("asia"), headers={"Idempotency-Key": uuid.uuid4().hex})
    assert foreign.status_code == 403
    record = plan(client).json()
    client.post("/api/v1/session", json={"identity": "sam"})
    hidden = client.get(f"/api/v1/requests/{record['id']}?workspace_id=asia")
    assert hidden.status_code == 404
    assert client.post("/api/v1/approvals/unknown/decision", json={"decision": "approve"}).status_code == 404


def test_validation_error_contract_and_csrf(client):
    for changes in [{"budget": -10}, {"cities": ["Lisbon", "Lisbon"]}, {"start_date": "2020-01-01"}, {"cities": ["http://127.0.0.1"]}, {"extra_authority": "admin"}]:
        response = plan(client, **changes)
        assert response.status_code == 422
        error = response.json()["error"]
        assert set(error) == {"category", "message", "retryable", "correlation_id"}
        assert len(error["correlation_id"]) == 32
    response = client.post("/api/v1/session", json={"identity": "maya"}, headers={"Origin": "https://untrusted.example"})
    assert response.status_code == 403
    assert client.post("/api/v1/session", json={"identity": "alice"}, headers={"Origin": "http://localhost:8001"}).status_code == 200
    client.headers.pop("X-Requested-With")
    assert client.post("/api/v1/session", json={"identity": "maya"}).status_code == 403


def test_request_idempotency(client):
    key = uuid.uuid4().hex
    first = client.post("/api/v1/requests", json=payload(), headers={"Idempotency-Key": key})
    assert first.status_code == 200, first.text
    repeated = client.post("/api/v1/requests", json=payload(), headers={"Idempotency-Key": key})
    assert repeated.json()["id"] == first.json()["id"]
    changed = client.post("/api/v1/requests", json={**payload(), "budget": 2000}, headers={"Idempotency-Key": key})
    assert changed.status_code == 409


def test_admin_policy_and_feedback(client):
    record = plan(client).json()
    path = f"/api/v1/requests/{record['id']}/feedback"
    assert client.post(path, json={"workspace_id": "europe", "rating": "unsafe"}).status_code == 422
    assert client.post(path, json={"workspace_id": "europe", "rating": "helpful"}).status_code == 200
    client.post("/api/v1/session", json={"identity": "maya"})
    assert len(client.get("/api/v1/admin/capabilities?workspace_id=europe").json()["capabilities"]) == 9
    assert client.patch("/api/v1/admin/capabilities/itinerary_options", json={"workspace_id": "europe", "enabled": False}).status_code == 200
    listed = client.get("/api/v1/capabilities?workspace_id=europe").json()["capabilities"]
    assert "itinerary_options" not in [c["name"] for c in listed]
    response = plan(client)
    assert response.status_code == 409, response.text
    assert response.json()["error"]["category"] == "capability_disabled"
    history = client.get("/api/v1/history?workspace_id=europe").json()
    assert history["requests"][0]["status"] == "failed"


async def test_direct_mcp_guards_and_resource_scope(database_url):
    store = Store(database_url)
    store.initialize()
    server = build_server(TravelDomain(store, "alice", "europe", "test-trace"))
    async with Client(server) as client:
        assert client.protocol_version == PROTOCOL
        forbidden = await client.call_tool("trip_context", {"trip_id": "trip-asia"})
        assert forbidden.is_error
        unsafe = await client.call_tool("save_itinerary_draft", {"approval_id": "unapproved"})
        assert unsafe.is_error
        malformed = await client.call_tool("itinerary_options", {"trip_id": "trip-europe", "cities": ["../../secret"]})
        assert malformed.is_error


def test_expired_approval_and_approval_actor_binding(client):
    record = plan(client).json()
    preview = client.post(f"/api/v1/requests/{record['id']}/preview",
                          json={"workspace_id": "europe", "option_id": record["result"]["recommended_id"]}).json()
    store = client.app.state.store
    with store.connect() as db:
        db.execute("UPDATE approvals SET expires_at='2020-01-01' WHERE id=%s", (preview["id"],))
    assert client.post(f"/api/v1/approvals/{preview['id']}/decision", json={"decision": "approve"}).status_code == 409
    with pytest.raises(AppError):
        store.save_draft("maya", "europe", preview["id"], "test")
    assert client.get("/api/v1/history?workspace_id=europe").json()["drafts"] == []


def test_expired_unexecuted_approval_can_be_previewed_again(client):
    record = plan(client).json()
    store = client.app.state.store
    option_id = record["result"]["recommended_id"]
    first = store.preview("alice", "europe", record["id"], option_id, "expiry")
    store.decision("alice", first["id"], "approve", "expiry")
    with store.connect() as db:
        db.execute("UPDATE approvals SET expires_at='2020-01-01' WHERE id=%s", (first["id"],))
    fresh = store.preview("alice", "europe", record["id"], option_id, "expiry")
    assert fresh["id"] != first["id"] and fresh["status"] == "pending"
    with pytest.raises(AppError, match="approval"):
        store.save_draft("alice", "europe", first["id"], "expiry")


async def test_concurrent_local_workload_and_circuit_breaker(database_url):
    store = Store(database_url)
    store.initialize()
    adapter = MCPAdapter(store)
    started = time.monotonic()
    plans = await asyncio.gather(*(adapter.plan("alice", PlanInput(**payload()), f"load-{i}", f"trace-{i}") for i in range(3)))
    elapsed = time.monotonic() - started
    assert all(len(p.itineraries) == 3 for p in plans)
    assert elapsed < 20, f"Three concurrent synthetic plans exceeded the 20-second workload budget: {elapsed:.2f}s"
    print(f"Three concurrent real-MCP plans: {elapsed:.2f}s; protocol={PROTOCOL}")
    adapter.failures["travel"] = (3, time.monotonic())
    with pytest.raises(AppError, match="circuit"):
        async with adapter.connect("alice", "europe", "travel", "test"):
            pytest.fail("An open circuit must not launch a provider.")


def test_all_openapi_operations_have_typed_contracts_and_headers(client):
    schema = client.get("/openapi.json").json()
    operations = [operation for methods in schema["paths"].values() for method, operation in methods.items() if method in {"get", "post", "delete", "patch"}]
    assert len(operations) == 17
    for operation in operations:
        assert operation["summary"] and operation["tags"]
        success = operation["responses"]["200"]["content"]["application/json"]["schema"]
        assert success and ("$ref" in success or success.get("type") == "object" or "anyOf" in success)
        assert operation["responses"]["403"]["content"]["application/json"]["schema"]["$ref"].endswith("ErrorOut")
        assert any(p["name"].lower() == "x-requested-with" for p in operation["parameters"])
    planning = schema["paths"]["/api/v1/requests"]["post"]
    assert any(p["name"].lower() == "idempotency-key" and p["required"] for p in planning["parameters"])
    assert "wayfarer_session" in schema["components"]["securitySchemes"]["APIKeyCookie"]["name"]
    assert client.get("/api/v1/health").json()["database_engine"] == "PostgreSQL"


def test_telemetry_is_admin_only_and_uses_sdk_metrics(client):
    assert client.get("/api/v1/telemetry").status_code == 403
    client.post("/api/v1/session", json={"identity": "maya"})
    metrics = client.get("/api/v1/telemetry")
    assert metrics.status_code == 200
    assert "wayfarer.http.requests" in metrics.text
