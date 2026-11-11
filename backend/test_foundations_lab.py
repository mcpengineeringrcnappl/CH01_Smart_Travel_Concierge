import asyncio

import pytest

from foundations_lab import journey


def test_separate_process_primitives():
    result = asyncio.run(journey())
    assert result["tools"] == ["estimate_trip"]
    assert result["estimate"] == {"days": 3, "total_eur": 300, "reservation_created": False}
    assert "Lisbon" in result["resource"]
    assert "do not book" in result["prompt"]


@pytest.mark.parametrize("days", [0, 31])
def test_invalid_tool_arguments(days):
    result = asyncio.run(journey(days))
    assert result["tool_is_error"] is True
    assert result["estimate"] is None