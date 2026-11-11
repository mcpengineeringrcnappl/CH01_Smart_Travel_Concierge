"""Minimal official-SDK server and separate-process client for the first lesson."""

import argparse
import asyncio
import json
import sys
from pathlib import Path
from typing import Annotated

from mcp import Client
from mcp.client.stdio import StdioServerParameters
from mcp.server.mcpserver import MCPServer
from pydantic import BaseModel, Field

server = MCPServer("first-travel-server", version="1.0.0")


class Estimate(BaseModel):
    days: int
    total_eur: int
    reservation_created: bool = False


@server.tool(structured_output=True)
def estimate_trip(days: Annotated[int, Field(ge=1, le=30)]) -> Estimate:
    """Estimate synthetic travel cost; never reserve or charge anything."""
    return Estimate(days=days, total_eur=days * 100)


@server.resource("guide://{city}")
def city_guide(city: str) -> str:
    """Expose a small application-selected reference resource."""
    guides = {"lisbon": "Lisbon: training budget is EUR 100 per day."}
    if city not in guides:
        raise ValueError("Unknown training city")
    return guides[city]


@server.prompt()
def plan_visit(city: str) -> str:
    """Return a user-selected prompt, not a generated model answer."""
    return f"Plan a synthetic visit to {city}; explain costs and do not book."


async def journey(days=3):
    parameters = StdioServerParameters(command=sys.executable, args=[str(Path(__file__).resolve()), "--server"])
    async with Client(parameters, raise_exceptions=True) as client:
        tools = await client.list_tools()
        estimate = await client.call_tool("estimate_trip", {"days": days})
        resource = await client.read_resource("guide://lisbon")
        prompt = await client.get_prompt("plan_visit", {"city": "Lisbon"})
        return {"tools": [tool.name for tool in tools.tools], "estimate": estimate.structured_content, "tool_is_error": estimate.is_error,
                "resource": resource.contents[0].text, "prompt": prompt.messages[0].content.text}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--server", action="store_true")
    arguments = parser.parse_args()
    if arguments.server:
        server.run(transport="stdio")
    else:
        print(json.dumps(asyncio.run(journey()), indent=2))