import hashlib
import json
import psycopg
from psycopg.rows import dict_row
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

USERS = {
    "alice": {"id": "alice", "name": "Alice Morgan", "role": "traveler", "workspaces": ["europe"]},
    "sam": {"id": "sam", "name": "Sam Chen", "role": "traveler", "workspaces": ["asia"]},
    "maya": {"id": "maya", "name": "Maya Patel", "role": "admin", "workspaces": ["europe", "asia"]},
}
WORKSPACES = {
    "europe": {"id": "europe", "name": "European escape", "trip_id": "trip-europe", "cities": ["Lisbon", "Porto", "Madrid"]},
    "asia": {"id": "asia", "name": "Southeast Asia explorer", "trip_id": "trip-asia", "cities": ["Singapore", "Penang", "Bangkok"]},
}
CAPABILITIES = {
    "trip_context": ("travel", "tool", "Read a tenant-scoped trip profile.", False),
    "itinerary_options": ("travel", "tool", "Compare synthetic rail, airline and hotel options.", False),
    "save_itinerary_draft": ("travel", "tool", "Save a local draft after independent user confirmation. Never books travel.", True),
    "trip_profile": ("travel", "resource", "Read the authorized trip profile with provenance.", False),
    "guided_plan": ("travel", "prompt", "Reviewed travel planning template, version 1.0.", False),
    "destination_guidance": ("reference", "tool", "Retrieve destination highlights and local guidance.", False),
    "booking_policy": ("reference", "tool", "Retrieve mock booking, cancellation and baggage policy.", False),
    "disruption_status": ("reference", "tool", "Retrieve explicitly synthetic disruption notices.", False),
    "policy_resource": ("reference", "resource", "Read the current provider-policy reference.", False),
}


def now():
    return datetime.now(timezone.utc).isoformat()


class AppError(Exception):
    def __init__(self, category, message, status=400, retryable=False):
        super().__init__(message)
        self.category = category
        self.message = message
        self.status = status
        self.retryable = retryable


def authorize(actor, workspace):
    if actor not in USERS or workspace not in USERS[actor]["workspaces"]:
        raise AppError("permission_denied", "This identity cannot access that workspace.", 403)


class Store:
    def __init__(self, dsn: str):
        self.dsn = dsn

    @contextmanager
    def connect(self):
        with psycopg.connect(self.dsn, row_factory=dict_row, connect_timeout=5) as connection:
            connection.execute("SET LOCAL lock_timeout = '10s'")
            yield connection

    def initialize(self):
        with self.connect() as db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS requests (
                  id TEXT PRIMARY KEY, actor TEXT NOT NULL, workspace TEXT NOT NULL,
                  status TEXT NOT NULL, payload TEXT NOT NULL, payload_hash TEXT NOT NULL,
                  idempotency_key TEXT NOT NULL, result TEXT, error TEXT,
                  created_at TEXT NOT NULL, correlation_id TEXT NOT NULL,
                  UNIQUE(actor, workspace, idempotency_key)
                );
                CREATE TABLE IF NOT EXISTS approvals (
                  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id),
                  actor TEXT NOT NULL, workspace TEXT NOT NULL, option_json TEXT NOT NULL,
                  status TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
                  UNIQUE(request_id, actor, option_json)
                );
                CREATE TABLE IF NOT EXISTS drafts (
                  id TEXT PRIMARY KEY, approval_id TEXT NOT NULL UNIQUE REFERENCES approvals(id),
                  actor TEXT NOT NULL, workspace TEXT NOT NULL, option_json TEXT NOT NULL,
                  created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit (
                  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor TEXT NOT NULL, workspace TEXT NOT NULL,
                  action TEXT NOT NULL, resource TEXT NOT NULL, outcome TEXT NOT NULL,
                  correlation_id TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS invocations (
                  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor TEXT NOT NULL, workspace TEXT NOT NULL,
                  request_id TEXT NOT NULL, provider TEXT NOT NULL, method TEXT NOT NULL,
                  protocol TEXT NOT NULL, duration_ms INTEGER NOT NULL,
                  outcome TEXT NOT NULL, correlation_id TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS feedback (
                  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id),
                  actor TEXT NOT NULL, workspace TEXT NOT NULL, rating TEXT NOT NULL,
                  reason TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS capabilities (
                  workspace TEXT NOT NULL, name TEXT NOT NULL, enabled BOOLEAN NOT NULL,
                  PRIMARY KEY(workspace, name)
                );
            """)
            with db.cursor() as cursor:
                cursor.executemany("INSERT INTO capabilities VALUES (%s, %s, TRUE) ON CONFLICT DO NOTHING",
                                   [(workspace, name) for workspace in WORKSPACES for name in CAPABILITIES])

    def audit(self, actor, workspace, action, resource, outcome, trace):
        with self.connect() as db:
            self._write_audit(db, actor, workspace, action, resource, outcome, trace)

    def _write_audit(self, db, actor, workspace, action, resource, outcome, trace):
        db.execute("INSERT INTO audit(actor,workspace,action,resource,outcome,correlation_id,created_at) VALUES(%s,%s,%s,%s,%s,%s,%s)",
                   (actor, workspace, action, resource, outcome, trace, now()))

    def guard(self, actor, workspace, capability=None, trip_id=None):
        authorize(actor, workspace)
        if trip_id is not None and trip_id != WORKSPACES[workspace]["trip_id"]:
            raise AppError("permission_denied", "That trip is outside the authorized workspace.", 403)
        if capability is not None:
            with self.connect() as db:
                row = db.execute("SELECT enabled FROM capabilities WHERE workspace=%s AND name=%s", (workspace, capability)).fetchone()
            if row is None or not row["enabled"]:
                raise AppError("capability_disabled", "This capability is disabled by workspace policy.", 409)

    def enabled(self, workspace):
        with self.connect() as db:
            return {row["name"]: bool(row["enabled"]) for row in db.execute("SELECT name,enabled FROM capabilities WHERE workspace=%s", (workspace,))}

    def request_record(self, actor, workspace, request_id):
        authorize(actor, workspace)
        with self.connect() as db:
            row = db.execute("SELECT * FROM requests WHERE id=%s AND actor=%s AND workspace=%s", (request_id, actor, workspace)).fetchone()
        if row is None:
            raise AppError("not_found", "Request not found in your permitted history.", 404)
        result = dict(row)
        for key in ("payload", "result", "error"):
            result[key] = json.loads(result[key]) if result[key] is not None else None
        result.pop("payload_hash")
        result.pop("idempotency_key")
        return result

    def create_request(self, actor, payload, key, trace):
        workspace = payload["workspace_id"]
        self.guard(actor, workspace, trip_id=payload["trip_id"])
        encoded = json.dumps(payload, sort_keys=True)
        digest = hashlib.sha256(encoded.encode()).hexdigest()
        request_id = uuid.uuid4().hex
        with self.connect() as db:
            previous = db.execute("SELECT id,payload_hash,status FROM requests WHERE actor=%s AND workspace=%s AND idempotency_key=%s", (actor, workspace, key)).fetchone()
            if previous:
                if previous["payload_hash"] != digest:
                    raise AppError("conflict", "This idempotency key belongs to a different request.", 409)
                if previous["status"] == "processing":
                    raise AppError("conflict", "The request is still processing. Inspect history before retrying.", 409)
                return previous["id"], False
            try:
                db.execute("INSERT INTO requests(id,actor,workspace,status,payload,payload_hash,idempotency_key,created_at,correlation_id) VALUES(%s,%s,%s,'processing',%s,%s,%s,%s,%s)",
                           (request_id, actor, workspace, encoded, digest, key, now(), trace))
            except psycopg.errors.UniqueViolation as error:
                raise AppError("conflict", "An identical request is being processed. Inspect history.", 409) from error
        return request_id, True

    def finish_request(self, request_id, result=None, error=None):
        with self.connect() as db:
            db.execute("UPDATE requests SET status=%s,result=%s,error=%s WHERE id=%s",
                       ("failed" if error else "completed", json.dumps(result) if result else None, json.dumps(error) if error else None, request_id))

    def preview(self, actor, workspace, request_id, option_id, trace):
        record = self.request_record(actor, workspace, request_id)
        if record["status"] != "completed":
            raise AppError("conflict", "Only a completed plan can be saved.", 409)
        option = next((o for o in record["result"]["itineraries"] if o["id"] == option_id), None)
        if option is None:
            raise AppError("not_found", "Itinerary option not found.", 404)
        if not option["within_budget"]:
            raise AppError("validation", "Increase the budget or select an affordable option before saving.", 422)
        self.guard(actor, workspace, "save_itinerary_draft")
        encoded = json.dumps(option, sort_keys=True)
        with self.connect() as db:
            db.execute("SELECT id FROM requests WHERE id=%s FOR UPDATE", (request_id,))
            existing = db.execute("SELECT * FROM approvals WHERE request_id=%s AND actor=%s AND option_json=%s FOR UPDATE", (request_id, actor, encoded)).fetchone()
            if existing and existing["status"] in ("pending", "approved") and existing["expires_at"] > now():
                return dict(existing)
            if existing:
                if db.execute("SELECT id FROM drafts WHERE approval_id=%s", (existing["id"],)).fetchone():
                    return dict(existing)
                db.execute("DELETE FROM approvals WHERE id=%s", (existing["id"],))
            approval_id = uuid.uuid4().hex
            expires = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()
            db.execute("INSERT INTO approvals VALUES(%s,%s,%s,%s,%s,'pending',%s,%s)",
                       (approval_id, request_id, actor, workspace, encoded, now(), expires))
            row = db.execute("SELECT * FROM approvals WHERE id=%s", (approval_id,)).fetchone()
            self._write_audit(db, actor, workspace, "preview_draft", approval_id, "pending", trace)
        return dict(row)

    def decision(self, actor, approval_id, decision, trace):
        with self.connect() as db:
            row = db.execute("SELECT * FROM approvals WHERE id=%s AND actor=%s FOR UPDATE", (approval_id, actor)).fetchone()
            if row is None:
                raise AppError("not_found", "Approval not found.", 404)
            authorize(actor, row["workspace"])
            target = "approved" if decision == "approve" else "rejected"
            if row["status"] == target:
                return dict(row)
            if row["status"] != "pending":
                raise AppError("conflict", "This approval already has a different decision.", 409)
            if row["expires_at"] <= now():
                raise AppError("approval_expired", "The approval expired. Create a fresh preview.", 409)
            db.execute("UPDATE approvals SET status=%s WHERE id=%s", (target, approval_id))
            self._write_audit(db, actor, row["workspace"], "approval_decision", approval_id, target, trace)
        return {**dict(row), "status": target}

    def save_draft(self, actor, workspace, approval_id, trace):
        self.guard(actor, workspace, "save_itinerary_draft")
        with self.connect() as db:
            row = db.execute("SELECT * FROM approvals WHERE id=%s AND actor=%s AND workspace=%s FOR UPDATE", (approval_id, actor, workspace)).fetchone()
            if row is None or row["status"] != "approved":
                raise AppError("approval_required", "A valid independent approval is required.", 403)
            existing = db.execute("SELECT * FROM drafts WHERE approval_id=%s", (approval_id,)).fetchone()
            if existing:
                return {"draft_id": existing["id"], "status": "saved", "duplicate_protected": True}
            if row["expires_at"] <= now():
                raise AppError("approval_expired", "The approval expired before execution.", 409)
            draft_id = f"draft-{uuid.uuid4().hex[:12]}"
            db.execute("INSERT INTO drafts VALUES(%s,%s,%s,%s,%s,%s)", (draft_id, approval_id, actor, workspace, row["option_json"], now()))
            self._write_audit(db, actor, workspace, "save_itinerary_draft", draft_id, "saved", trace)
        return {"draft_id": draft_id, "status": "saved", "duplicate_protected": False}
