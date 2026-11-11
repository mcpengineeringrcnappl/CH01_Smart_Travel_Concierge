from datetime import date, timedelta
from unittest.mock import Mock

import pytest
from pydantic import ValidationError

from app.domain import TravelDomain
from app.models import FeedbackInput, PlanInput
from app.store import AppError, Store, authorize


def valid_plan(**changes):
    return PlanInput(**{
        "workspace_id": "europe", "trip_id": "trip-europe", "cities": ["Lisbon", "Porto", "Madrid"],
        "start_date": date.today() + timedelta(days=14), "end_date": date.today() + timedelta(days=19),
        "budget": 1800, "travelers": 1, **changes,
    })


@pytest.mark.parametrize("changes", [
    {"budget": 99}, {"travelers": 5}, {"cities": ["Lisbon", "Lisbon"]},
    {"end_date": date.today() + timedelta(days=15)},
])
def test_invalid_plan_arguments(changes):
    with pytest.raises(ValidationError):
        valid_plan(**changes)


def test_price_equals_transport_plus_room_nights():
    domain = TravelDomain(Mock(spec=Store), "alice", "europe", "unit")
    plan = valid_plan(travelers=3)
    result = domain.options(**plan.model_dump(exclude={"workspace_id", "question"}))
    for option in result["itineraries"]:
        assert option["total_price"] == sum(s["price"] for s in option["segments"]) + sum(s["nights"] * s["nightly_rate"] for s in option["stays"])
        assert sum(s["nights"] for s in option["stays"]) == 5


def test_domain_denies_foreign_destinations():
    domain = TravelDomain(Mock(spec=Store), "alice", "europe", "unit")
    with pytest.raises(AppError, match="outside"):
        domain.validate_cities(["Bangkok"])


def test_authorization_and_feedback_rules():
    with pytest.raises(AppError):
        authorize("alice", "asia")
    with pytest.raises(ValidationError):
        FeedbackInput(workspace_id="europe", rating="unsafe", reason=" ")


def test_unaffordable_options_are_not_savable_recommendations():
    domain = TravelDomain(Mock(spec=Store), "alice", "europe", "unit")
    plan = valid_plan(budget=100)
    result = domain.options(**plan.model_dump(exclude={"workspace_id", "question"}))
    assert all(not option["within_budget"] for option in result["itineraries"])
