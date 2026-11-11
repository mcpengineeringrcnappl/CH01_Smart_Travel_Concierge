from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

City = Literal["Lisbon", "Porto", "Madrid", "Singapore", "Penang", "Bangkok"]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PlanFields(Contract):
    workspace_id: str = Field(min_length=1, max_length=40)
    trip_id: str = Field(min_length=1, max_length=40)
    cities: list[City] = Field(min_length=2, max_length=4)
    start_date: date
    end_date: date
    budget: int = Field(ge=100, le=20000)
    travelers: int = Field(ge=1, le=4)
    preference: Literal["balanced", "budget", "comfort"] = "balanced"
    question: str = Field(default="", max_length=500)


class PlanInput(PlanFields):
    @model_validator(mode="after")
    def validate_trip(self):
        days = (self.end_date - self.start_date).days
        if not 2 <= days <= 14:
            raise ValueError("Trip duration must be between 2 and 14 nights.")
        if self.start_date < date.today():
            raise ValueError("Departure must not be in the past.")
        if len(set(self.cities)) != len(self.cities):
            raise ValueError("Choose distinct cities.")
        if len(self.cities) > days:
            raise ValueError("Allow at least one night per city.")
        return self


class Source(Contract):
    provider: str
    label: str
    uri: str
    updated_at: str
    synthetic: bool = True


class Segment(Contract):
    origin: str
    destination: str
    mode: Literal["rail", "flight"]
    duration: str
    price: int
    provider: str


class Stay(Contract):
    city: str
    hotel: str
    nights: int
    nightly_rate: int


class Itinerary(Contract):
    id: str
    title: str
    style: Literal["balanced", "budget", "comfort"]
    total_price: int
    currency: Literal["EUR"] = "EUR"
    within_budget: bool
    segments: list[Segment]
    stays: list[Stay]
    summary: str


class Destination(Contract):
    city: str
    country: str
    highlight: str
    advice: str


class Notice(Contract):
    city: str
    severity: Literal["info", "warning"]
    title: str
    detail: str


class Policy(Contract):
    cancellation: str
    booking: str
    baggage: str


class PlanResult(Contract):
    itineraries: list[Itinerary]
    destinations: list[Destination]
    disruptions: list[Notice]
    policy: Policy
    sources: list[Source]
    recommended_id: str
    template: str
    template_version: str
    protocol_version: str
    limitations: str


class LoginInput(Contract):
    identity: Literal["alice", "sam", "maya"]


class ContextInput(Contract):
    workspace_id: str = Field(min_length=1, max_length=40)


class ApprovalInput(ContextInput):
    option_id: str = Field(min_length=1, max_length=80)


class DecisionInput(Contract):
    decision: Literal["approve", "reject"]


class FeedbackInput(ContextInput):
    rating: Literal["helpful", "incorrect", "unsafe"]
    reason: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def reason_for_flag(self):
        if self.rating != "helpful" and not self.reason.strip():
            raise ValueError("A flagged result needs a reason.")
        return self


class CapabilityUpdate(ContextInput):
    enabled: bool
