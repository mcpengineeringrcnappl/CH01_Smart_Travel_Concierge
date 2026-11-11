import math
from datetime import date

from .models import Destination, Itinerary, PlanInput, Segment, Stay
from .store import AppError, Store, WORKSPACES

FIXTURE_DATE = "2026-11-06T12:30:00Z"
DESTINATIONS = {
    "Lisbon": ("Portugal", "Trams, tiled streets & Atlantic light", "Reserve time for Alfama. Use public transport rather than driving in the historic centre."),
    "Porto": ("Portugal", "Riverside walks & beautiful bridges", "Explore Ribeira on foot. Allow extra time on steep streets and cobbled paths."),
    "Madrid": ("Spain", "Art-filled afternoons & late-night tapas", "Book museum entry in advance. Keep a relaxed afternoon for Retiro Park."),
    "Singapore": ("Singapore", "Gardens, hawker culture & skyline views", "Use the MRT and bring a refillable water bottle for warm, humid days."),
    "Penang": ("Malaysia", "Heritage streets & extraordinary food", "Walk George Town in the morning and respect local photography and temple guidance."),
    "Bangkok": ("Thailand", "River journeys & golden temples", "Use river transit where practical and follow temple dress requirements."),
}


def source(provider, label, uri):
    return {"provider": provider, "label": label, "uri": uri, "updated_at": FIXTURE_DATE, "synthetic": True}


class TravelDomain:
    def __init__(self, store: Store, actor: str, workspace: str, trace: str):
        store.guard(actor, workspace)
        self.store, self.actor, self.workspace, self.trace = store, actor, workspace, trace

    def check(self, capability, trip_id=None):
        self.store.guard(self.actor, self.workspace, capability, trip_id)

    def trip_context(self, trip_id):
        self.check("trip_context", trip_id)
        return {"trip_id": trip_id, "workspace_id": self.workspace, "cities": WORKSPACES[self.workspace]["cities"],
                "classification": "synthetic demo data", "source": source("travel", "Trip profile", f"travel://trips/{trip_id}")}

    def validate_cities(self, cities):
        if not set(cities).issubset(WORKSPACES[self.workspace]["cities"]):
            raise AppError("permission_denied", "These destinations are outside the selected trip context.", 403)

    def options(self, trip_id, cities, start_date, end_date, budget, travelers, preference):
        self.check("itinerary_options", trip_id)
        plan = PlanInput(workspace_id=self.workspace, trip_id=trip_id, cities=cities, start_date=start_date,
                         end_date=end_date, budget=budget, travelers=travelers, preference=preference)
        self.validate_cities(plan.cities)
        nights = (plan.end_date - plan.start_date).days
        options = []
        for style, title, multiplier, rate in [("budget", "The thoughtful explorer", 0.8, 72), ("balanced", "A little of everything", 1.0, 108), ("comfort", "The effortless escape", 1.4, 164)]:
            segments = []
            for origin, destination in zip(cities, cities[1:]):
                rail = {origin, destination} == {"Lisbon", "Porto"}
                base = 42 if rail else 118
                segments.append(Segment(origin=origin, destination=destination, mode="rail" if rail else "flight",
                                        duration="2h 50m" if rail else "1h 35m", price=round(base * multiplier) * travelers,
                                        provider="Lusitania Rail · mock" if rail else "Horizon Air · mock"))
            stays = [Stay(city=city, hotel=f"{city} {'Garden House' if style == 'budget' else 'Atelier Hotel' if style == 'balanced' else 'Grand Riverside'}",
                          nights=nights // len(cities) + (1 if index < nights % len(cities) else 0), nightly_rate=rate * math.ceil(travelers / 2))
                     for index, city in enumerate(cities)]
            total = sum(s.price for s in segments) + sum(s.nights * s.nightly_rate for s in stays)
            options.append(Itinerary(id=f"{trip_id}-{style}", title=title, style=style, total_price=total,
                                     within_budget=total <= budget, segments=segments, stays=stays,
                                     summary={"budget": "Independent hotels and practical connections, with room in the budget to explore.",
                                              "balanced": "Characterful stays and easy connections without overplanning your days.",
                                              "comfort": "Upgraded stays and flexible travel choices for a slower, easier journey."}[style]).model_dump())
        recommended = next((o["id"] for o in options if o["style"] == preference and o["within_budget"]),
                           next((o["id"] for o in options if o["within_budget"]), options[0]["id"]))
        return {"itineraries": options, "recommended_id": recommended,
                "source": source("travel", "Airline, rail & hotel fixtures", "mock://travel/providers/v1")}

    def guidance(self, cities):
        self.check("destination_guidance")
        self.validate_cities(cities)
        return {"destinations": [Destination(city=c, country=DESTINATIONS[c][0], highlight=DESTINATIONS[c][1], advice=DESTINATIONS[c][2]).model_dump() for c in cities],
                "source": source("reference", "Destination guide", "mock://destinations/guide-v1")}

    def policy(self):
        self.check("booking_policy")
        return {"policy": {"cancellation": "Mock fare rules: refundable within 24 hours; later cancellation depends on fare class.",
                           "booking": "Information only. Saving a draft does not reserve seats, charge a card or create a booking.",
                           "baggage": "Mock allowance: one cabin bag. Check the real provider before purchase."},
                "source": source("reference", "Provider policy · version 1.0", "reference://policy/current")}

    def disruptions(self, cities):
        self.check("disruption_status")
        self.validate_cities(cities)
        city = "Porto" if "Porto" in cities else cities[0]
        return {"disruptions": [{"city": city, "severity": "warning", "title": "Allow a little extra transfer time",
                                "detail": "Synthetic scenario: platform maintenance may add 20 minutes. This is not a live disruption alert."}],
                "source": source("reference", "Disruption scenario", "mock://disruptions/scenario-v1")}
