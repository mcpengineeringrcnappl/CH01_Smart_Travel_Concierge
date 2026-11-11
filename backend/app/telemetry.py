import json

from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import InMemoryMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider


class Telemetry:
    def __init__(self):
        resource = Resource.create({"service.name": "wayfarer-api", "service.version": "2.0.0"})
        self.traces = TracerProvider(resource=resource)
        self.tracer = self.traces.get_tracer("wayfarer")
        self.reader = InMemoryMetricReader()
        self.meters = MeterProvider(resource=resource, metric_readers=[self.reader])
        meter = self.meters.get_meter("wayfarer")
        self.requests = meter.create_counter("wayfarer.http.requests", unit="{request}")
        self.latency = meter.create_histogram("wayfarer.http.duration", unit="ms")
        self.tools = meter.create_counter("wayfarer.mcp.calls", unit="{call}")

    def snapshot(self):
        data = self.reader.get_metrics_data()
        return json.loads(data.to_json()) if data else {"resource_metrics": []}

    def close(self):
        self.meters.shutdown()
        self.traces.shutdown()
