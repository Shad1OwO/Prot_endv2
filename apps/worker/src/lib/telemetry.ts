import { metrics, type Meter } from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

/**
 * Worker metrics are pushed over OTLP/HTTP to the collector, which re-exposes
 * them to Prometheus under the `tourism_` namespace, e.g.
 * media_scan_failed → tourism_media_scan_failed_total.
 */
export interface WorkerMetrics {
  mediaScanCompleted(result: "clean" | "infected" | "invalid" | "missing"): void;
  mediaScanFailed(): void;
  aiPlanGenerated(generatedBy: "llm" | "heuristic"): void;
  setQueueWaiting(queue: string, waiting: number): void;
  setClamavUp(up: boolean): void;
  shutdown(): Promise<void>;
}

export function createWorkerMetrics(options: { serviceName: string; otlpEndpoint?: string }): WorkerMetrics {
  let provider: MeterProvider | null = null;
  let meter: Meter;
  if (options.otlpEndpoint) {
    provider = new MeterProvider({
      resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: options.serviceName }),
      readers: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter({ url: `${options.otlpEndpoint.replace(/\/$/, "")}/v1/metrics` }),
          exportIntervalMillis: 15_000,
        }),
      ],
    });
    meter = provider.getMeter(options.serviceName);
  } else {
    meter = metrics.getMeter(options.serviceName); // no-op without an SDK
  }

  const completed = meter.createCounter("media_scan_completed", { description: "Media scans finished, by verdict" });
  const failed = meter.createCounter("media_scan_failed", { description: "Media scan job attempts that errored" });
  const plans = meter.createCounter("ai_plans_generated", { description: "AI trip plans produced, by generator" });
  const queueWaiting = new Map<string, number>();
  let clamavUp = 0;
  meter.createObservableGauge("queue_waiting_jobs", { description: "Jobs waiting (incl. delayed) per queue" }).addCallback((r) => {
    for (const [queue, value] of queueWaiting) r.observe(value, { queue });
  });
  meter.createObservableGauge("clamav_up", { description: "1 when clamd answered the last PING" }).addCallback((r) => r.observe(clamavUp));

  return {
    mediaScanCompleted: (result) => completed.add(1, { result }),
    mediaScanFailed: () => failed.add(1),
    aiPlanGenerated: (generatedBy) => plans.add(1, { generated_by: generatedBy }),
    setQueueWaiting: (queue, waiting) => queueWaiting.set(queue, waiting),
    setClamavUp: (up) => {
      clamavUp = up ? 1 : 0;
    },
    async shutdown() {
      await provider?.shutdown();
    },
  };
}
