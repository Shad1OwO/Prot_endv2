import { Elysia } from "elysia";
import { SpanKind, SpanStatusCode, trace, type Tracer } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { PrometheusExporter, PrometheusSerializer } from "@opentelemetry/exporter-prometheus";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

export const METRICS_PREFIX = "tourism";
export type Dependency = "postgres" | "redis";

export interface Telemetry {
  recordRequest(method: string, route: string, status: number, durationSeconds: number): void;
  setDependencyUp(dependency: Dependency, up: boolean): void;
  recordAiPlanRequest(outcome: "accepted" | "rate_limited"): void;
  renderPrometheus(): Promise<string>;
  readonly tracer: Tracer;
  shutdown(): Promise<void>;
}

export interface TelemetryOptions {
  serviceName: string;
  /** OTLP/HTTP base URL of the collector, e.g. http://otel-collector:4318. Traces are disabled when unset. */
  otlpEndpoint?: string;
}

/**
 * Metrics are pulled by Prometheus from `/api/metrics` (a PrometheusExporter
 * reader without its own HTTP server); traces are pushed to the OTel collector.
 */
export function createTelemetry(options: TelemetryOptions): Telemetry {
  const resource = resourceFromAttributes({ [ATTR_SERVICE_NAME]: options.serviceName });
  const exporter = new PrometheusExporter({ preventServerStart: true, prefix: METRICS_PREFIX });
  const serializer = new PrometheusSerializer(METRICS_PREFIX, false, undefined, false, true);
  const meterProvider = new MeterProvider({ resource, readers: [exporter] });
  const meter = meterProvider.getMeter(options.serviceName);

  const requests = meter.createCounter("http_requests", {
    description: "HTTP requests handled by the API",
  });
  const duration = meter.createHistogram("http_request_duration_seconds", {
    description: "HTTP request latency",
    advice: { explicitBucketBoundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] },
  });
  const aiPlanRequests = meter.createCounter("ai_plan_requests", {
    description: "AI trip planner requests by outcome",
  });

  const dependencyState = new Map<Dependency, number>();
  meter
    .createObservableGauge("dependency_up", { description: "1 when the dependency answered the last health check" })
    .addCallback((result) => {
      for (const [dependency, value] of dependencyState) result.observe(value, { dependency });
    });

  let tracerProvider: TracerProvider | null = null;
  if (options.otlpEndpoint) {
    tracerProvider = new TracerProvider({
      resource,
      spanProcessors: [
        new BatchSpanProcessor({
          exporter: new OTLPTraceExporter({ url: `${options.otlpEndpoint.replace(/\/$/, "")}/v1/traces` }),
        }),
      ],
    });
  }
  const tracer = tracerProvider ? tracerProvider.getTracer(options.serviceName) : trace.getTracer(options.serviceName);

  return {
    tracer,
    recordRequest(method, route, status, durationSeconds) {
      const attributes = { method, route, status: String(status) };
      requests.add(1, attributes);
      duration.record(durationSeconds, attributes);
    },
    setDependencyUp(dependency, up) {
      dependencyState.set(dependency, up ? 1 : 0);
    },
    recordAiPlanRequest(outcome) {
      aiPlanRequests.add(1, { outcome });
    },
    async renderPrometheus() {
      const { resourceMetrics } = await exporter.collect();
      return serializer.serialize(resourceMetrics);
    },
    async shutdown() {
      await Promise.allSettled([meterProvider.shutdown(), tracerProvider?.shutdown()]);
    },
  };
}

function statusCode(value: unknown, fallback: number): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d{3}$/.test(value)) return Number(value);
  return fallback;
}

/**
 * Request metrics + spans, and the internal-only `/api/metrics` endpoint.
 * Every request that came through Cloudflare carries `cf-connecting-ip`, so its
 * presence means "public internet": the metrics endpoint answers 404.
 */
export function telemetryPlugin(telemetry: Telemetry) {
  const started = new WeakMap<Request, number>();
  return new Elysia({ name: "telemetry" })
    .onRequest(({ request }) => {
      started.set(request, performance.now());
    })
    .onAfterResponse({ as: "global" }, ({ request, route, set, path }) => {
      const start = started.get(request);
      if (start === undefined) return;
      const seconds = (performance.now() - start) / 1000;
      const status = statusCode(set.status, 200);
      const routeLabel = route && route.length > 0 ? route : "unmatched";
      if (routeLabel === "/api/metrics") return;
      telemetry.recordRequest(request.method, routeLabel, status, seconds);
      const span = telemetry.tracer.startSpan(`${request.method} ${routeLabel}`, {
        kind: SpanKind.SERVER,
        startTime: performance.timeOrigin + start,
        attributes: { "http.request.method": request.method, "http.route": routeLabel, "url.path": path, "http.response.status_code": status },
      });
      if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
    })
    .get("/api/metrics", async ({ request, status }) => {
      if (request.headers.has("cf-connecting-ip")) return status(404, { error: "not_found", message: "Not Found" });
      return new Response(await telemetry.renderPrometheus(), {
        headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" },
      });
    }, { detail: { hide: true } });
}
