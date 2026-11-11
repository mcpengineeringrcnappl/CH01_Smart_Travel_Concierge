import json

from mcp.server.mcpserver.exceptions import ResourceError
from pydantic import JsonValue

from .domain import TravelDomain
from .mcp_support import READ, new_server, tool_result
from .models import City
from .store import AppError


def build_server(domain: TravelDomain):
    server = new_server("reference")

    @server.tool(annotations=READ, structured_output=True)
    def destination_guidance(cities: list[City]) -> dict[str, JsonValue]:
        """Retrieve scoped destination guidance from deterministic fixtures."""
        return tool_result(domain.guidance, cities)

    @server.tool(annotations=READ, structured_output=True)
    def booking_policy() -> dict[str, JsonValue]:
        """Retrieve mock cancellation, booking and baggage policy."""
        return tool_result(domain.policy)

    @server.tool(annotations=READ, structured_output=True)
    def disruption_status(cities: list[City]) -> dict[str, JsonValue]:
        """Retrieve synthetic disruption notices, explicitly not live operational data."""
        return tool_result(domain.disruptions, cities)

    @server.resource("reference://policy/current", name="policy_resource", mime_type="application/json")
    def policy_resource() -> str:
        """Read the current mock provider policy."""
        try:
            domain.check("policy_resource")
            return json.dumps(domain.policy())
        except AppError as error:
            raise ResourceError(error.message) from error

    return server
