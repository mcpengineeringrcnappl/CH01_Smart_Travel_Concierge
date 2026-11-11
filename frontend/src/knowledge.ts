export const topics = [
  { id: 'about', title: 'About this Project', subtitle: 'The brief, the boundaries, the learning outcomes' },
  { id: 'architecture', title: 'Architecture & MCP', subtitle: 'Follow the host, client and server boundaries' },
  { id: 'workflow', title: 'The Travel Workflow', subtitle: 'From a question to an independently approved draft' },
  { id: 'code', title: 'Explain the Code', subtitle: 'A guided walk through the actual implementation' },
  { id: 'tools', title: 'Tools & Frameworks', subtitle: 'Every technology, its job, and its limits' },
  { id: 'glossary', title: 'Term glossary', subtitle: 'Plain-language definitions with project examples' },
  { id: 'api', title: 'API Contracts', subtitle: 'REST is the UI boundary; MCP is the provider boundary' },
] as const
export type TopicId = typeof topics[number]['id']
export interface Question { prompt: string; options: string[]; correct: number; explanation: string }
function q(prompt: string, answer: string, wrong: [string, string, string], explanation: string): Question {
  const choices = [answer, ...wrong]
  const rotate = prompt.length % 4
  return { prompt, options: [...choices.slice(rotate), ...choices.slice(0, rotate)], correct: (4 - rotate) % 4, explanation }
}
export const quizzes: Record<TopicId, Question[]> = {
  about: [
    q('What is the primary purpose of Wayfarer Lite?', 'Teach a bounded MCP travel workflow', ['Sell airline tickets', 'Train a foundation model', 'Store passport scans'], 'Chapter 1 introduces host/client/server boundaries with a complete synthetic workflow.'),
    q('What happens when a draft is confirmed?', 'A local PostgreSQL draft is saved', ['A flight is booked', 'A credit card is charged', 'A hotel receives a reservation'], 'Approval permits one local database write, not an external booking.'),
    q('Where does inventory come from?', 'Deterministic synthetic fixtures', ['Live airline inventory', 'A scraped booking website', 'A random language model response'], 'All sample prices, hotels, policies and notices are clearly synthetic.'),
    q('Which identity can access both regional workspaces?', 'Maya', ['Alice', 'Sam', 'Every visitor without a session'], 'Maya is the synthetic administrator; Alice has Europe and Sam has Asia.'),
    q('Does selecting a demo identity prove real-world identity?', 'No, production authentication is still needed', ['Yes, it verifies a passport', 'Yes, the name is a password', 'Yes, the browser authenticates everyone'], 'The identity picker is intentionally not production authentication.'),
    q('How is the free-text preference interpreted?', 'It is captured, not interpreted by an LLM', ['It invokes an external LLM', 'It bypasses validation', 'It becomes a system instruction'], 'The planner uses structured inputs and deterministic rules without an external model.'),
    q('What is the classification of demonstration data?', 'Synthetic learning data', ['Approved payment data', 'Live personal records', 'Production provider secrets'], 'No real personal or regulated data is required.'),
  ],
  architecture: [
    q('Which component owns orchestration and approval policy?', 'The FastAPI host/BFF', ['The CSS stylesheet', 'A provider description', 'The database image'], 'The host retains authority over workflow and human approval.'),
    q('What does an MCP tool represent here?', 'A typed callable capability', ['A database password', 'A React component', 'A browser cookie'], 'Tools expose structured operations with declared arguments and side-effect hints.'),
    q('How is a resource different from a tool?', 'It exposes readable context at a scoped URI', ['It must charge a payment', 'It can never have provenance', 'It replaces authorization'], 'Trip profiles and reference policy are read-only resources with source metadata.'),
    q('What is the role of a governed prompt?', 'A reviewed and versioned workflow template', ['A command to bypass policy', 'A secret API key', 'A live booking engine'], 'Prompt templates guide a workflow without overriding host authority.'),
    q('Which transport connects the local MCP client and servers?', 'SDK-managed stdio subprocess transport', ['Unrestricted browser sockets', 'SQL over localStorage', 'A fabricated REST tool endpoint'], 'The official SDK handles real MCP framing and request correlation over stdio.'),
    q('Where are the two provider implementations defined?', 'travel_mcp.py and reference_mcp.py', ['Both hidden in CSS', 'Inside PostgreSQL triggers only', 'Inside the browser cookie'], 'Each MCP server has its own module and bounded responsibility.'),
    q('Do tool annotations replace server-side authorization?', 'No, annotations are descriptive hints', ['Yes, any hint authorizes a write', 'Yes, descriptions grant administrator scope', 'Only when the UI is hidden'], 'Trusted scope and persisted approvals are checked independently at execution time.'),
  ],
  workflow: [
    q('What is checked before invoking a trip workflow?', 'Identity, workspace and structured input validity', ['Only the button color', 'Only the browser width', 'Only whether the user typed a city'], 'The server validates trusted actor context and the complete request contract.'),
    q('How many options does the deterministic planner return?', 'Three styles', ['Exactly one flight ticket', 'An unbounded stream', 'Zero unless a payment is made'], 'Budget, balanced and comfort options are derived from the same bounded input.'),
    q('What happens to an option above the budget?', 'Draft saving is blocked', ['It is silently booked', 'The budget is increased automatically', 'Approval is skipped'], 'Both UI gating and backend validation protect the budget boundary.'),
    q('What does rejecting a preview do?', 'Records rejection without saving a draft', ['Deletes all request history', 'Books the cheapest flight', 'Disables the tenant'], 'A rejection has no draft-writing side effect.'),
    q('How long is a new pending approval valid?', 'Ten minutes', ['Forever', 'One year', 'Until the browser loses focus'], 'The server checks approval expiration before execution.'),
    q('What should a user do after stopping a slow request?', 'Inspect history before retrying', ['Assume the provider was cancelled', 'Use a different identity to retry the write', 'Delete the database volume'], 'Stopping browser waiting does not guarantee server work was cancelled.'),
    q('Why can a confirmed approval safely be retried?', 'A unique approval reference prevents duplicate drafts', ['Every retry is trusted automatically', 'The UI hides the button forever', 'Drafts are kept only in memory'], 'The database locks the approval and returns an existing draft on a repeated confirmation.'),
  ],
  code: [
    q('Which module defines inbound Pydantic validation?', 'models.py', ['App.css', 'Dockerfile', 'main.tsx'], 'PlanInput validates route, dates, party size and budget.'),
    q('Which module exposes UI-facing REST endpoints?', 'api.py', ['knowledge.ts', 'index.html', 'reference fixture text only'], 'FastAPI routes bind identity, validation, orchestration and response contracts.'),
    q('Where are PostgreSQL transactions and row locks implemented?', 'store.py', ['The login button', 'The Vite proxy', 'The SVG artwork'], 'Persistence uses parameterized SQL, transactions and SELECT FOR UPDATE.'),
    q('What responsibility belongs to mcp_adapter.py?', 'SDK connections, discovery and tool orchestration', ['Rendering travel cards', 'Storing a password in localStorage', 'Choosing a CSS animation'], 'The adapter isolates protocol-specific lifecycle and error handling from domain rules.'),
    q('Which module calculates synthetic itinerary prices?', 'domain.py', ['The Swagger page', 'The browser cookie', 'The glossary'], 'The domain layer computes transport plus room-night totals deterministically.'),
    q('Why are values passed as SQL parameters?', 'To keep input separate from SQL syntax', ['To make inputs executable SQL', 'To avoid all database constraints', 'To authorize any actor'], 'Psycopg parameters prevent user text from being treated as query syntax.'),
    q('Why do draft creation and audit insertion share a transaction?', 'Both commit or both roll back', ['To bypass consent', 'To hide failed actions', 'To replace unique constraints'], 'An audit failure must not leave a committed but unrecorded draft.'),
  ],
  tools: [
    q('What is React responsible for?', 'Interactive presentation and accessible controls', ['Owning the database credentials', 'Authorizing all writes alone', 'Running the PostgreSQL engine'], 'The UI presents workflows; backend policy remains authoritative.'),
    q('What does TypeScript add to this project?', 'Static checking of frontend contracts', ['Runtime provider authentication', 'Automatic database backups', 'Live travel inventory'], 'TypeScript catches incompatible component and API usage during builds.'),
    q('What provides the backend HTTP API?', 'FastAPI', ['Vite', 'Lucide', 'Vitest'], 'FastAPI exposes validated REST endpoints and generates OpenAPI.'),
    q('Which database adapter executes parameterized SQL?', 'Psycopg 3', ['React Router', 'Lucide React', 'pytest alone'], 'Psycopg connects Python to PostgreSQL and manages transactional connections.'),
    q('What starts the database, backend and frontend together?', 'Docker Compose', ['A glossary entry', 'A CSS keyframe', 'An MCP prompt'], 'Compose defines health checks, dependency ordering, networking and persistent storage.'),
    q('Which stack provides runtime tracing and metrics?', 'OpenTelemetry SDK', ['Only a screenshot', 'The browser date picker', 'The mock hotel name'], 'OpenTelemetry creates trace contexts, HTTP latency histograms and operation counters.'),
    q('Which tools test the Python and React code?', 'pytest and Vitest with Testing Library', ['Swagger alone', 'CSS alone', 'The identity picker alone'], 'Backend unit/integration tests and frontend component tests exercise different contracts.'),
  ],
  glossary: [
    q('What is an idempotency key?', 'A key that binds a retry to the same command payload', ['A database administrator password', 'A destination identifier', 'A CSS selector'], 'The same actor/workspace/key with a changed payload is rejected.'),
    q('What does provenance describe?', 'The source and freshness of returned data', ['The screen resolution', 'The user password', 'A guarantee of real-time availability'], 'Each fixture source includes a provider, URI, timestamp and synthetic flag.'),
    q('What is tenant scope?', 'The permitted workspace boundary for an actor', ['A browser theme', 'A flight seat class', 'A replacement for input validation'], 'Alice cannot access the Asia workspace even by crafting an HTTP request.'),
    q('What is a circuit breaker?', 'A temporary block after repeated dependency failures', ['An automatic booking button', 'A user password reset', 'A database deletion feature'], 'This demo opens a provider circuit after three transport failures for fifteen seconds.'),
    q('What does BFF mean?', 'Backend for Frontend', ['Booking Fare Filter', 'Browser File Format', 'Budget Flight Fixture'], 'The BFF adapts backend capabilities to UI contracts while enforcing policy.'),
    q('What is a correlation ID?', 'An identifier linking a request to its evidence and errors', ['A payment credential', 'The trip price', 'A security permission by itself'], 'Trace identifiers connect safe error messages, audit records and tool invocations.'),
    q('What is a row lock used for here?', 'Serializing decisions on the same approval', ['Freezing the whole UI', 'Disabling all PostgreSQL users', 'Skipping expiration checks'], 'SELECT FOR UPDATE prevents concurrent confirmations from racing on one approval row.'),
  ],
  api: [
    q('Which document is the machine-readable REST contract?', 'OpenAPI at /openapi.json', ['A screenshot only', 'The CSS bundle', 'A database password'], 'The UI explorer and Swagger share the same generated OpenAPI specification.'),
    q('Which header is required for application writes?', 'X-Requested-With: wayfarer', ['Authorization: any-user', 'X-Skip-Approval: true', 'Origin: any-site'], 'The same-origin header guard is documented and enforced on write requests.'),
    q('How is the demo session sent to the backend?', 'An HttpOnly same-origin cookie', ['A token stored in every glossary entry', 'A credential embedded in URLs', 'A hidden CSS variable'], 'The browser sends the session cookie; JavaScript does not read it.'),
    q('Which endpoint only creates an approval preview?', 'POST /requests/{request_id}/preview', ['GET /health', 'GET /history', 'DELETE /session'], 'Preview binds an exact saved option; confirmation is a separate endpoint.'),
    q('What does a 403 response represent?', 'A denied origin, role or workspace permission', ['A successful booking', 'A harmless price estimate', 'An instruction to skip authentication'], 'The structured error explains the safe category and correlation context.'),
    q('Is the UI-facing REST API itself the MCP transport?', 'No, the adapter uses the official MCP SDK separately', ['Yes, any REST route is automatically MCP', 'Yes, PostgreSQL is MCP', 'Only when a page animates'], 'The BFF REST contract and provider MCP contract are distinct boundaries.'),
    q('What should be checked before retrying a failed write?', 'History, retryability and correlation evidence', ['Only the animation speed', 'Only the selected font', 'Whether the price is round'], 'A transport error does not prove that no side effect occurred.'),
  ],
}

export const glossary = [
  ['MCP host', 'The application that owns user interaction, orchestration and policy; here, the FastAPI application plus its React interface.'],
  ['MCP client', 'The SDK-managed connection to one provider server. The adapter opens bounded stdio connections.'],
  ['MCP server', 'A provider exposing typed tools, readable resources and/or governed prompts.'],
  ['Tool', 'A callable capability with an argument schema and declared side effects. Annotations are hints, not permission.'],
  ['Resource', 'Readable contextual data addressed by URI, such as travel://trips/trip-europe.'],
  ['Prompt', 'A discoverable, reviewed workflow template. This project retrieves it but does not invoke an external LLM.'],
  ['Provenance', 'Provider, source URI, fixture timestamp and synthetic classification accompanying a result.'],
  ['BFF', 'Backend for Frontend: the policy and contract boundary between presentation and providers.'],
  ['Tenant / workspace', 'The authorized business context: Europe or Asia. Scope is enforced server-side.'],
  ['Idempotency', 'Retries of the same approved operation do not produce duplicate drafts. Keys are bound to actor, workspace and payload.'],
  ['Correlation ID', 'A trace identifier connecting requests, invocation timings, safe errors and audit events.'],
  ['Circuit breaker', 'A temporary provider block after repeated transport failures; three failures open a fifteen-second circuit.'],
  ['Row lock', 'PostgreSQL SELECT FOR UPDATE serializes competing decisions on the same approval.'],
  ['OpenAPI / Swagger', 'OpenAPI describes HTTP contracts; Swagger UI renders and exercises that description. Neither replaces MCP.'],
  ['OpenTelemetry', 'Vendor-neutral trace and metric APIs. Here: real SDK spans, counters and latency histograms.'],
]

export const technologies = [
  ['React + TypeScript', 'Accessible components and statically checked UI contracts.', 'frontend/src/App.tsx'],
  ['React Router', 'Client-side navigation with deep links and browser history.', 'frontend/src/main.tsx'],
  ['Vite', 'UI development server, build pipeline and same-origin API/Swagger proxy.', 'frontend/vite.config.ts'],
  ['Lucide + CSS / SVG', 'Local icons, animated architecture diagrams and reduced-motion-aware visual feedback.', 'frontend/src/learning.css'],
  ['Python 3.13 + FastAPI', 'HTTP BFF, trusted context, orchestration and generated OpenAPI / Swagger.', 'backend/app/api.py'],
  ['Pydantic 2', 'Strict inbound validation and typed outbound contracts.', 'backend/app/models.py + contracts.py'],
  ['Official MCP SDK 2.3.0', 'Real tools/resources/prompts over stdio; pinned 2026-07-28 protocol.', 'backend/app/mcp_adapter.py'],
  ['PostgreSQL 17 + Psycopg 3', 'Durable workflow state, parameterized SQL, row locks and atomic audit writes.', 'backend/app/store.py'],
  ['OpenTelemetry SDK', 'HTTP and MCP spans, request counters and latency histograms; no sensitive bodies.', 'backend/app/telemetry.py'],
  ['Docker Compose', 'Three health-checked services, private database network and persistent PostgreSQL volume.', 'compose.yaml'],
  ['pytest + pytest-asyncio', 'Domain unit tests and real MCP/PostgreSQL integration tests in isolated schemas.', 'backend/tests/'],
  ['Vitest + Testing Library', 'React interactions, approval controls, API boundaries and knowledge assessment tests.', 'frontend/src/*.test.tsx'],
]

export const walkthrough = [
  ['api.py', 'The trusted HTTP boundary', 'A session supplies the actor. Routes validate workspace access, accept typed input, call the MCP adapter and return response models. OpenAPI is generated from these same declarations.', '@app.post("/api/v1/requests", response_model=RequestOut)\nasync def plan(body: PlanInput, request: Request, ...):\n    request_id, fresh = store.create_request(...)\n    result = await adapter.plan(actor, body, request_id, trace)'],
  ['models.py / contracts.py', 'Validate at both edges', 'PlanInput rejects invalid dates, repeated cities and excessive party sizes. Response contracts describe results independently, so historical plans remain readable after their departure date.', 'class PlanInput(PlanFields):\n    @model_validator(mode="after")\n    def validate_trip(self):\n        # Validate duration, departure and distinct cities.'],
  ['mcp_adapter.py', 'Keep MCP out of domain rules', 'The official Client owns protocol framing and discovery. Each provider is started with a trusted actor/workspace and database URL in its environment, not a user-selected endpoint.', 'async with Client(params, read_timeout_seconds=5) as client:\n    tools = await client.list_tools()\n    result = await client.call_tool(name, arguments)'],
  ['travel_mcp.py / reference_mcp.py', 'One file per MCP server', 'Travel exposes trip context, options, a draft write, a trip resource and a governed prompt. Reference exposes destinations, policy, disruptions and a policy resource.', '@server.tool(annotations=READ, structured_output=True)\ndef trip_context(trip_id: str) -> dict[str, JsonValue]:\n    return tool_result(domain.trip_context, trip_id)'],
  ['domain.py', 'Deterministic travel decisions', 'The domain validates trip scope, prices transport for every traveler, allocates hotel nights, and chooses budget/balanced/comfort recommendations. No model is secretly called.', 'total = sum(s.price for s in segments) + sum(\n    s.nights * s.nightly_rate for s in stays\n)'],
  ['store.py', 'A durable approval boundary', 'A transaction locks the approval row, checks actor, workspace, decision and expiry, reuses an existing draft on retry, and commits the draft together with its audit event.', 'SELECT * FROM approvals\nWHERE id=%s AND actor=%s AND workspace=%s\nFOR UPDATE\n\n# INSERT draft and audit using the same connection.'],
  ['telemetry.py / tests/', 'Evidence instead of assumptions', 'OpenTelemetry tracks API/tool operations without request bodies. Tests cover contracts, tenancy, malformed input, approval expiry, duplicate prevention, rollback and concurrent real-MCP plans.', 'with telemetry.tracer.start_as_current_span("mcp.itinerary_options"):\n    result = await client.call_tool(name, arguments)\n\n# PostgreSQL tests use a unique test_<uuid> schema.'],
]
