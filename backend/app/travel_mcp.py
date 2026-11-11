import json
from datetime import date

from mcp.server.mcpserver.exceptions import ResourceError, ToolError
from pydantic import JsonValue

from .domain import TravelDomain
from .mcp_support import READ, WRITE, new_server, tool_result
from .models import City
from .store import AppError


def build_server(domain: TravelDomain):
    server = new_server("travel")

    @server.tool(annotations=READ, structured_output=True)
    def trip_context(trip_id: str) -> dict[str, JsonValue]:
        """Retrieve an authorized synthetic trip context."""
        return tool_result(domain.trip_context, trip_id)

    @server.tool(annotations=READ, structured_output=True)
    def itinerary_options(trip_id: str, cities: list[City], start_date: date, end_date: date,
                          budget: int, travelers: int, preference: str) -> dict[str, JsonValue]:
        """Compare bounded mock airline, rail and hotel options. Never books travel."""
        return tool_result(domain.options, trip_id, cities, start_date, end_date, budget, travelers, preference)

    @server.tool(annotations=WRITE, structured_output=True)
    def save_itinerary_draft(approval_id: str) -> dict[str, JsonValue]:
        """Save one local itinerary draft after a persisted actor-bound approval; duplicate protected."""
        return tool_result(domain.store.save_draft, domain.actor, domain.workspace, approval_id, domain.trace)

    @server.resource("travel://trips/{trip_id}", name="trip_profile", mime_type="application/json")
    def trip_profile(trip_id: str) -> str:
        """Read the authorized trip profile."""
        try:
            domain.check("trip_profile", trip_id)
            return json.dumps(domain.trip_context(trip_id))
        except AppError as error:
            raise ResourceError(error.message) from error

    @server.prompt(name="guided_plan")
    def guided_plan(trip_id: str) -> str:
        """Reviewed travel planning prompt, version 1.0."""
        try:
            domain.check("guided_plan", trip_id)
        except AppError as error:
            raise ToolError(error.message) from error
        return f"Template v1.0 · Wayfarer travel team: compare options for {trip_id}; cite fixture sources, respect budget and tenant scope, and never book travel."

    return server
