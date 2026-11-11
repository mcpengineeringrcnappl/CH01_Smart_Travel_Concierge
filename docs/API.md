# API reference

The running backend generates the authoritative [OpenAPI document](http://localhost:5173/openapi.json). The React **API Explorer** renders all operations, parameters, request schemas, response schemas and shared models from that document. [Swagger UI](http://localhost:5173/docs) supports interactive writes as well as reads.

## Conventions

- Base path: `/api/v1`. Same-origin frontend proxy: `http://localhost:5173`.
- JSON request and response bodies; dates use `YYYY-MM-DD`.
- Select a synthetic identity with `POST /session`. The server sets an HttpOnly, SameSite Strict cookie; the browser sends it automatically. Never paste a database password into Swagger.
- Every write requires `X-Requested-With: wayfarer`. Swagger declares this header with its required literal value prefilled.
- Planning requires an `Idempotency-Key` header, 8–100 characters. Retry the same key only with identical input, actor and workspace.
- `workspace_id` is an explicit query/body context, not an authorization grant. The authenticated actor must independently be authorized.
- Responses carry `X-Correlation-ID`. History and tool evidence retain workflow traces.
- Admin routes require Maya. History remains actor-specific even for administrators.

## Complete HTTP catalogue

Paths below are relative to `/api/v1`. All input/output models, bounds and required fields are expandable in Swagger and the in-app explorer.

| Method | Path | Purpose | Input | Success contract | Access |
|---|---|---|---|---|---|
| GET | `/demo-identities` | List synthetic users | None | `IdentitiesOut` | Public demo |
| POST | `/session` | Select identity; issue cookie | `LoginInput` | `UserOut` | Public demo + write guard |
| GET | `/session` | Current identity | Session cookie | `UserOut` | Session |
| DELETE | `/session` | Invalidate session | Write guard | `StatusOut` | Current session if present |
| GET | `/workspaces` | Authorized trip contexts | None | `WorkspacesOut` | Session |
| GET | `/capabilities` | Discover enabled tools/resources/prompts | `workspace_id` query | `CapabilitiesOut` | Scoped session |
| GET | `/resources/{name}` | Read trip or policy resource | Name + `workspace_id` query | `TripProfileOut` or `PolicyOut` | Scoped session |
| POST | `/requests` | Generate deterministic itinerary plan | `PlanInput` + idempotency header | `RequestOut` | Scoped session |
| GET | `/requests/{request_id}` | Plan, failure and invocation evidence | ID + `workspace_id` query | `RequestOut` | Request owner |
| GET | `/history` | Latest 50 requests, drafts and audit entries each | `workspace_id` query | `HistoryOut` | Actor + workspace |
| POST | `/requests/{request_id}/preview` | Create/reuse exact-option approval preview | `ApprovalInput` | `ApprovalOut` | Request owner |
| POST | `/approvals/{approval_id}/decision` | Confirm a local draft or reject | `DecisionInput` | `DecisionOut` | Approval owner |
| POST | `/requests/{request_id}/feedback` | Helpful rating or incorrect/unsafe flag | `FeedbackInput` | `StatusOut` | Request owner |
| GET | `/admin/capabilities` | Catalogue including disabled capabilities | `workspace_id` query | `CapabilitiesOut` | Scoped administrator |
| PATCH | `/admin/capabilities/{name}` | Change workspace policy and audit it | `CapabilityUpdate` | `CapabilityStatusOut` | Scoped administrator |
| GET | `/health` | PostgreSQL readiness and protocol metadata | None | `HealthOut` | Public local demo |
| GET | `/telemetry` | OpenTelemetry runtime metrics | None | SDK metrics JSON | Administrator |

Documentation endpoints: `/docs`, `/redoc`, `/openapi.json`. The frontend proxies these paths to FastAPI. The explorer only offers safe GET execution; Swagger supports explicit body/header entry for writes.

### Planning

```json
{
  "workspace_id": "europe",
  "trip_id": "trip-europe",
  "cities": ["Lisbon", "Porto", "Madrid"],
  "start_date": "2027-01-10",
  "end_date": "2027-01-15",
  "budget": 1800,
  "travelers": 1,
  "preference": "balanced",
  "question": "A relaxed multi-city escape"
}
```

Choose future dates when running this example. Bounds: 2–14 nights; 2–4 distinct eligible cities; at least one night per city; budget 100–20000 sample EUR; 1–4 travelers; preference `budget`, `balanced` or `comfort`; question up to 500 characters. Free text is recorded, not interpreted by an LLM.

The result includes three options, destination context, policy, synthetic disruption notices, five source records, governed template/version and protocol version. The detail endpoint additionally exposes five tool invocations with provider, duration, outcome and trace.

### Approval and feedback

1. Preview: `{"workspace_id":"europe","option_id":"<id from result>"}`.
2. Decision: `{"decision":"approve"}` or `{"decision":"reject"}`.
3. Approval expires after ten minutes, binds the exact persisted option and actor/workspace, and cannot authorize an above-budget option.
4. Approving invokes the write tool after recording the decision. PostgreSQL row locking and a unique approval constraint prevent duplicates. Draft and audit commit together.
5. Feedback: `{"workspace_id":"europe","rating":"helpful","reason":""}`. Ratings `incorrect` and `unsafe` require a non-empty reason.

No operation creates a real provider reservation or payment.

## Error contract

```json
{
  "error": {
    "category": "permission_denied",
    "message": "This identity cannot access that workspace.",
    "retryable": false,
    "correlation_id": "32-character-trace-id"
  }
}
```

| HTTP | Meaning / categories |
|---|---|
| 401 | `authentication_required` |
| 403 | `permission_denied`, `approval_required` |
| 404 | `not_found` in the permitted scope |
| 409 | `conflict`, `capability_disabled`, `approval_expired` |
| 422 | `validation` |
| 502 | `provider_contract`, `protocol_mismatch` |
| 503 | `dependency_unavailable`, `storage_unavailable` |

Check history before retrying writes. Provider read deadlines are five seconds, bounded connection contexts twenty seconds. Three transport failures open a fifteen-second circuit. Browser cancellation only stops waiting; it is not proof of provider cancellation. There are no hidden automatic write retries.

## MCP provider contracts

These are **MCP capabilities**, not additional REST routes. Transport: official SDK-managed stdio. SDK **2.3.0**, pinned protocol **2026-07-28**. No legacy handshake is manually fabricated.

| Module | Surface | Capability | Contract / effects |
|---|---|---|---|
| `travel_mcp.py` | Tool | `trip_context` | Authorized trip ID -> profile + source; read-only |
| `travel_mcp.py` | Tool | `itinerary_options` | Trip, cities, dates, budget, party, preference -> three priced options; read-only |
| `travel_mcp.py` | Tool | `save_itinerary_draft` | Persisted approval ID -> local draft ID, status and duplicate flag; approval-required write |
| `travel_mcp.py` | Resource template | `trip_profile` | `travel://trips/{trip_id}`; scoped JSON with provenance |
| `travel_mcp.py` | Prompt | `guided_plan` | Trip ID -> reviewed template version 1.0; does not invoke an LLM |
| `reference_mcp.py` | Tool | `destination_guidance` | Authorized cities -> guidance + source; read-only |
| `reference_mcp.py` | Tool | `booking_policy` | Policy + source; read-only |
| `reference_mcp.py` | Tool | `disruption_status` | Authorized cities -> synthetic notices + source; read-only |
| `reference_mcp.py` | Resource | `policy_resource` | `reference://policy/current`; mock policy + source |

Declared argument schemas are visible through actual SDK discovery in **Capabilities**. Tools use structured output and explicit annotations. Annotations are descriptive hints; server authorization, enabled-capability policy and independent approval are still enforced. Retrieved content never becomes policy authority.
