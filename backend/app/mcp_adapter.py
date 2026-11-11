import asyncio
import json
import logging
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

from mcp import Client
from mcp.client.stdio import StdioServerParameters
from mcp.shared.exceptions import MCPError

from .models import PlanInput, PlanResult
from .store import AppError, CAPABILITIES, Store, now

LOGGER = logging.getLogger("travel.protocol")
PROTOCOL = "2026-07-28"


class MCPAdapter:
    def __init__(self, store: Store):
        self.store = store
        self.telemetry = None
        self.slots = asyncio.Semaphore(8)
        self.failures: dict[str, tuple[int, float]] = {}

    @asynccontextmanager
    async def connect(self, actor, workspace, provider, trace):
        self.store.guard(actor, workspace)
        count, last_failure = self.failures.get(provider, (0, 0.0))
        if count >= 3 and time.monotonic() - last_failure < 15:
            raise AppError("dependency_unavailable", "Provider circuit is temporarily open. Retry after 15 seconds.", 503, True)
        params = StdioServerParameters(
            command=sys.executable,
            args=["-m", "app.mcp_server", "--provider", provider,
                  "--actor", actor, "--workspace", workspace, "--trace", trace],
            cwd=Path(__file__).resolve().parent.parent,
            env={"PYTHONUNBUFFERED": "1", "PYTHONDONTWRITEBYTECODE": "1", "DATABASE_URL": self.store.dsn},
        )
        try:
            async with self.slots, asyncio.timeout(20):
                async with Client(params, read_timeout_seconds=5) as client:
                    pending_error = None
                    try:
                        if client.protocol_version != PROTOCOL:
                            raise AppError("protocol_mismatch", "Provider does not support the pinned MCP baseline.", 502)
                        yield client
                    except AppError as error:
                        # Close the SDK task group before surfacing a domain failure to the REST layer.
                        pending_error = error
                if pending_error is not None:
                    raise pending_error
            self.failures[provider] = (0, 0.0)
        except* (TimeoutError, OSError, MCPError) as errors:
            self.failures[provider] = (count + 1, time.monotonic())
            LOGGER.warning("provider_failure provider=%s trace=%s", provider, trace)
            raise AppError("dependency_unavailable", "The travel provider could not complete the request. Retry safely or inspect history.", 503, True) from errors

    async def invoke(self, client, actor, workspace, request_id, provider, name, arguments, trace):
        self.store.guard(actor, workspace, name)
        started = time.monotonic()
        outcome = "failed"
        try:
            if self.telemetry is not None:
                with self.telemetry.tracer.start_as_current_span(f"mcp.{name}") as span:
                    span.set_attribute("mcp.provider", provider)
                    result = await client.call_tool(name, arguments)
                self.telemetry.tools.add(1, {"mcp.provider": provider, "mcp.tool": name})
            else:
                result = await client.call_tool(name, arguments)
            if result.is_error:
                text = "\n".join(item.text for item in result.content if item.type == "text")
                try:
                    detail = json.loads(text)
                except json.JSONDecodeError as error:
                    raise AppError("provider_contract", "The provider rejected the tool invocation.", 502) from error
                if not isinstance(detail, dict) or set(detail) != {"category", "message", "status", "retryable"}:
                    raise AppError("provider_contract", "The provider returned an invalid error contract.", 502)
                allowed = {"validation", "permission_denied", "capability_disabled", "approval_required", "approval_expired", "conflict", "not_found"}
                if detail["category"] not in allowed:
                    raise AppError("provider_contract", "The provider returned an unsupported error category.", 502)
                raise AppError(detail["category"], detail["message"], detail["status"], detail["retryable"])
            if not isinstance(result.structured_content, dict):
                raise AppError("provider_contract", "The provider returned invalid structured content.", 502)
            outcome = "completed"
            return result.structured_content
        finally:
            duration = round((time.monotonic() - started) * 1000)
            with self.store.connect() as db:
                db.execute("INSERT INTO invocations(actor,workspace,request_id,provider,method,protocol,duration_ms,outcome,correlation_id,created_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                           (actor, workspace, request_id, provider, name, client.protocol_version, duration, outcome, trace, now()))
            LOGGER.info("tool_invocation provider=%s method=%s outcome=%s duration_ms=%s trace=%s", provider, name, outcome, duration, trace)

    async def catalogue(self, actor, workspace, trace, include_disabled=False):
        enabled = self.store.enabled(workspace)
        async def provider_catalogue(provider):
            async with self.connect(actor, workspace, provider, trace) as client:
                descriptors = []
                tools = await client.list_tools()
                for tool in tools.tools:
                    if tool.name not in CAPABILITIES:
                        raise AppError("provider_contract", "Unregistered provider capability.", 502)
                    descriptors.append({"name": tool.name, "kind": "tool", "description": tool.description,
                                        "input_schema": tool.input_schema, "uri": None})
                resources = await client.list_resources()
                templates = await client.list_resource_templates()
                for resource in [*resources.resources, *templates.resource_templates]:
                    descriptors.append({"name": resource.name, "kind": "resource", "description": resource.description,
                                        "input_schema": {}, "uri": str(resource.uri if hasattr(resource, "uri") else resource.uri_template)})
                prompts = await client.list_prompts()
                for prompt in prompts.prompts:
                    descriptors.append({"name": prompt.name, "kind": "prompt", "description": prompt.description,
                                        "input_schema": {argument.name: "string" for argument in prompt.arguments or []}, "uri": None})
                result = []
                for descriptor in descriptors:
                    name = descriptor["name"]
                    if name not in CAPABILITIES:
                        raise AppError("provider_contract", "Provider descriptor is not registered.", 502)
                    if enabled[name] or include_disabled:
                        result.append({**descriptor, "provider": provider, "owner": "Wayfarer travel team",
                                       "enabled": enabled[name], "approved": True, "side_effect": CAPABILITIES[name][3],
                                       "protocol_version": client.protocol_version})
                return result
        groups = await asyncio.gather(*(provider_catalogue(p) for p in ("travel", "reference")))
        return [item for group in groups for item in group]

    async def plan(self, actor, plan: PlanInput, request_id, trace):
        workspace = plan.workspace_id
        async def travel():
            async with self.connect(actor, workspace, "travel", trace) as client:
                context = await self.invoke(client, actor, workspace, request_id, "travel", "trip_context", {"trip_id": plan.trip_id}, trace)
                options = await self.invoke(client, actor, workspace, request_id, "travel", "itinerary_options",
                                            plan.model_dump(mode="json", exclude={"workspace_id", "question"}), trace)
                self.store.guard(actor, workspace, "guided_plan", plan.trip_id)
                prompt = await client.get_prompt("guided_plan", {"trip_id": plan.trip_id})
                template = "\n".join(message.content.text for message in prompt.messages if message.content.type == "text")
                return context, options, template
        async def reference():
            async with self.connect(actor, workspace, "reference", trace) as client:
                guidance = await self.invoke(client, actor, workspace, request_id, "reference", "destination_guidance", {"cities": plan.cities}, trace)
                policy = await self.invoke(client, actor, workspace, request_id, "reference", "booking_policy", {}, trace)
                disruptions = await self.invoke(client, actor, workspace, request_id, "reference", "disruption_status", {"cities": plan.cities}, trace)
                return guidance, policy, disruptions
        tasks = [asyncio.create_task(travel()), asyncio.create_task(reference())]
        try:
            (context, options, template), (guidance, policy, disruptions) = await asyncio.gather(*tasks)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        return PlanResult(itineraries=options["itineraries"], recommended_id=options["recommended_id"],
                          destinations=guidance["destinations"], policy=policy["policy"], disruptions=disruptions["disruptions"],
                          sources=[context["source"], options["source"], guidance["source"], policy["source"], disruptions["source"]],
                          template=template, template_version="1.0", protocol_version=PROTOCOL,
                          limitations="Deterministic planning with synthetic provider fixtures, not an LLM or live availability. Prices are examples in EUR; nothing is booked.")

    async def save(self, actor, workspace, request_id, approval_id, trace):
        async with self.connect(actor, workspace, "travel", trace) as client:
            return await self.invoke(client, actor, workspace, request_id, "travel", "save_itinerary_draft", {"approval_id": approval_id}, trace)

    async def resource(self, actor, workspace, name, trip_id, trace):
        self.store.guard(actor, workspace, name, trip_id if name == "trip_profile" else None)
        provider = CAPABILITIES[name][0]
        uri = f"travel://trips/{trip_id}" if name == "trip_profile" else "reference://policy/current"
        async with self.connect(actor, workspace, provider, trace) as client:
            result = await client.read_resource(uri)
            if len(result.contents) != 1 or not hasattr(result.contents[0], "text"):
                raise AppError("provider_contract", "The resource did not match its text contract.", 502)
            return json.loads(result.contents[0].text)
