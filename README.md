# Wayfarer Lite - Chapter 1 Smart Travel Concierge

Python + React implementation of the [Chapter 1 PRD](../../MCP_Chapterwise_Project_PRDs_Python_React_v1/PRDs/CH01_Smart_Travel_Concierge.md) and [shared standards](../../MCP_Chapterwise_Project_PRDs_Python_React_v1/Architecture/Shared_Architecture_and_Engineering_Standards.md). Three Docker Compose services: **PostgreSQL 17**, **FastAPI/Python 3.13**, and **React/TypeScript**.

## Start with Docker Compose

Requires a running Docker engine and Compose v2. No external API key or locally installed Python/Node is needed.

```sh
cd "/Users/rchencha/Box Sync/Courses/Python/Sessions/56 GenAI/44.books/B.Engineering/7.MCP Engineering/projects/implementations/CH01_Smart_Travel_Concierge"

# Create local credentials only if absent. Never overwrite credentials for an existing database.
umask 077
if [ ! -f .env ]; then
  docker run --rm python:3.13-slim python -c \
    "import secrets; print('POSTGRES_PASSWORD=' + secrets.token_urlsafe(32))" > .env
fi

docker compose up --build -d --wait
docker compose ps
```

| Surface | URL |
|---|---|
| Application | http://localhost:5173 |
| Knowledge Base | http://localhost:5173/knowledge/about |
| Explain the Code | http://localhost:5173/knowledge/code |
| In-app API Explorer | http://localhost:5173/api |
| Swagger UI | http://localhost:5173/docs (also http://localhost:8001/docs) |
| OpenAPI JSON | http://localhost:5173/openapi.json |
| Check My Understanding | http://localhost:5173/quiz |
| Backend readiness | http://localhost:8001/api/v1/health |

Ports 5173 and 8001 bind only to localhost. PostgreSQL is **not published to the host**; the backend and MCP subprocesses use the internal Compose network. Generated `.env` credentials are ignored by version control. The explicit `10.253.44.0/24` bridge avoids the exhausted default address pool on the original machine; set `TRAVEL_SUBNET` to another unused private `/24` if needed. Do not prune other projects' networks.

```sh
docker compose logs --tail=80 backend frontend postgres
docker compose stop
docker compose up -d --wait
docker compose down
```

`stop` and `down` retain the PostgreSQL named volume. Do not use `down -v` unless intentionally erasing demo data. The earlier SQLite volume and local database are left untouched; this PostgreSQL version starts a separate data store and does not silently migrate legacy records.

## Walk through the project

1. Choose **Alice** (Europe), **Sam** (Asia), or **Maya** (administrator, both workspaces). This is synthetic identity selection, not production authentication.
2. Generate a plan. Compare budget, balanced and comfort options, source freshness, booking policy and synthetic disruptions.
3. Expand **Request & protocol evidence**: five actual MCP tool calls and the governed prompt feed the plan.
4. Preview an affordable option, then confirm or reject independently. Confirming saves one local draft, never a booking or payment.
5. Check **History & audit** for scoped requests, saved drafts and trace evidence. Maya can govern capabilities in **Administration**.
6. Open **API Explorer** for all 17 REST operations, schemas and safe authenticated GET execution. Use Swagger to exercise explicitly entered writes.
7. Explore the Knowledge Base's left submenu: **About this Project**, **Architecture & MCP**, **The Travel Workflow**, **Explain the Code**, **Tools & Frameworks**, **Term glossary**, and **API Contracts**.
8. **Check My Understanding** is the final left navigation menu. Each of seven topics has seven authored multiple-choice questions: **49 total**, with scoring, explanations and retry.

## Technologies and code map

| Technology | Actual use / files |
|---|---|
| Python 3.13 / FastAPI | HTTP BFF, trusted identity, policy, workflow and OpenAPI: `backend/app/api.py` |
| Pydantic 2 | Strict input rules and output contracts: `models.py`, `contracts.py` |
| Official MCP SDK 2.3.0 | SDK client, discovery, structured results and stdio lifecycle: `mcp_adapter.py` |
| MCP protocol 2026-07-28 | Explicit runtime baseline check; no hand-written transport or certification claim |
| PostgreSQL 17 / Psycopg 3 | Durable workflow/audit metadata, parameterized SQL, transactions and row locks: `store.py` |
| OpenTelemetry SDK | Actual HTTP/MCP spans, HTTP latency histograms and operation counters: `telemetry.py`; admin `/api/v1/telemetry` |
| React / TypeScript / React Router | Typed accessible screens, deep links and browser history: `frontend/src/` |
| Vite / Lucide / local CSS & SVG | Same-origin proxy, local icons, animated diagrams and reduced-motion-aware transitions |
| Docker Compose | Database, backend and frontend health checks, dependency ordering and persistent volume |
| pytest / pytest-asyncio | Unit, PostgreSQL integration, real-MCP protocol and concurrency tests |
| Vitest / Testing Library | UI contracts, approvals, API explorer, glossary and assessment behavior |
| Playwright / Chromium | Real-browser journeys, Swagger writes, responsive checks and reproducible screenshots |

**One file per MCP server:** [travel_mcp.py](backend/app/travel_mcp.py) and [reference_mcp.py](backend/app/reference_mcp.py). `mcp_server.py` only launches the selected server; `mcp_support.py` shares annotations/error handling. There is no hidden agent framework or external model.

```text
React UI -> FastAPI identity / policy -> official MCP client
                                      -> travel_mcp.py
                                      -> reference_mcp.py
FastAPI + providers -> PostgreSQL workflow / approvals / audit / policy
FastAPI + MCP calls -> OpenTelemetry traces / counters / latency
```

See the [complete API and MCP reference](docs/API.md). Knowledge Base code excerpts are shortened teaching fragments; source files contain the full implementation.

## Tests

Verified on the final Compose build: **22 backend tests, 15 frontend tests, and 4 real-browser acceptance tests pass**; frontend build and lint are clean. PostgreSQL request, draft and audit counts were unchanged after restarting both PostgreSQL and the backend.

Run against the already-started Compose stack:

```sh
docker compose exec -T backend python -m pytest -q -p no:cacheprovider
docker compose exec -T frontend npm run test
docker compose exec -T frontend npm run build
docker compose exec -T frontend npm run lint
```

To regenerate all screenshots and run the real-browser checks against Compose, use a local Node environment:

```sh
cd frontend
npm ci
npx playwright install chromium
npm run test:e2e
```

Playwright tests the complete approval/audit workflow, all assessment topics, live API reads, a real Swagger session write, and ten application routes at desktop, 390px and 320px widths. It writes actual screenshots into `docs/screenshots/`.

Backend integration tests create a unique PostgreSQL `test_<uuid>` schema per test and remove only that schema; they do not erase application tables. Unit tests cover pricing, route scope, validation, feedback and budget boundaries. Integration tests exercise actual SDK servers, approval expiry, tenant scope, duplicate prevention, audit rollback, governance, OpenAPI and telemetry. Three concurrent real-MCP plans must complete within a measured 20-second workload budget; this is not a production p95 SLO.

Frontend tests verify confirmation/rejection, sample pricing, budget gating, pending locks, safe API errors, schema rendering, seven questions per topic, scoring/reset and glossary filtering.

## Working screenshots

Captured from the running PostgreSQL-backed Compose application, not mockups:

| Planner and generated options | Knowledge Base |
|---|---|
| ![Working travel planner](docs/screenshots/01-planner.png) | ![Knowledge Base about and architecture](docs/screenshots/02-knowledge-base.png) |

| Explain the Code | API Explorer |
|---|---|
| ![Code walkthrough](docs/screenshots/03-code-walkthrough.png) | ![Live API documentation](docs/screenshots/04-api-explorer.png) |

| Check My Understanding | Swagger |
|---|---|
| ![Seven-question topic assessment](docs/screenshots/05-understanding.png) | ![Generated Swagger API documentation](docs/screenshots/06-swagger.png) |

[Mobile layout](docs/screenshots/07-mobile.png), [PostgreSQL-backed history/audit](docs/screenshots/08-history.png), and [generated options with evidence](docs/screenshots/09-generated-options.png).

## Lite boundaries and production gates

- All inventory, hotel names, prices, guidance, policies and notices are synthetic fixtures, snapshot November 6, 2026; sample pricing is EUR even for Asia.
- Planning is deterministic; free text is stored but not semantically interpreted by an LLM. No real reservations or payments exist.
- Sessions are in memory, HttpOnly and SameSite Strict; write headers/origins are checked. Anyone with local demo access can choose Maya. Production needs real identity, HTTPS, deployed authorization and credential rotation.
- Pending approvals expire after ten minutes. PostgreSQL locks the approval row; a unique approval reference prevents duplicate drafts. Draft and audit commit atomically.
- Stopping browser waiting may not stop provider work. Inspect history before retrying. An interrupted backend can leave a request `processing`; durable jobs/recovery are a production gate.
- OpenTelemetry metrics are in memory and reset on restart. The local demo uses correlated trace IDs and audit evidence; production needs a configured exporter, collector, retention, alerting and confirmed latency/availability SLOs.
- Vite serves the frontend for local learning. Production should use a built static deployment and hardened reverse proxy, TLS/database access controls, retention and backup/restore drills.
