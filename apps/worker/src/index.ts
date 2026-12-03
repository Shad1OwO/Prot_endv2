import { Queue, Worker, type Job } from "bullmq";
import { createDb } from "@tourism/db";
import { QUEUE_NAMES, type AiPlanJobData, type MediaScanJobData, type TrendingSyncJobData } from "@tourism/shared";
import { loadWorkerEnv } from "@tourism/shared/env";
import { pingClamd, scanBuffer } from "./lib/clamav";
import { r2WorkerStorage } from "./lib/r2-worker";
import { createWorkerRedis, ioredisResultStore } from "./lib/redis";
import { createWorkerMetrics } from "./lib/telemetry";
import { processAiPlan } from "./processors/ai-planner";
import { markScanAbandoned, processMediaScan } from "./processors/media-scan";
import { TRENDING_SYNC_EVERY_MS, processTrendingSync } from "./processors/trending-sync";

const env = loadWorkerEnv();
if (env.isProduction && env.CLAMAV_BYPASS_DEV) {
  console.warn("[worker] CLAMAV_BYPASS_DEV is set but ignored because NODE_ENV=production");
}
if (env.clamavBypass) console.warn("[worker] CLAMAV_BYPASS_DEV=true — uploads are NOT virus-scanned (development only)");

const metrics = createWorkerMetrics({
  serviceName: env.OTEL_SERVICE_NAME ?? "tourism-worker",
  otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
});
const { db, close: closeDb } = createDb(env.DATABASE_URL, { max: 5 });
const connection = createWorkerRedis(env.REDIS_URL);
const store = ioredisResultStore(connection);
const storage = r2WorkerStorage(env);
const clamd = { host: env.CLAMAV_HOST, port: env.CLAMAV_PORT };

const mediaScanWorker = new Worker<MediaScanJobData>(
  QUEUE_NAMES.mediaScan,
  (job) =>
    processMediaScan(
      { db, storage, cache: store, metrics, scan: (bytes) => scanBuffer(clamd, bytes), clamavBypass: env.clamavBypass },
      job.data,
    ),
  { connection, concurrency: 4 },
);
mediaScanWorker.on("failed", (job: Job<MediaScanJobData> | undefined, error) => {
  metrics.mediaScanFailed();
  console.error(`[media-scan] attempt ${job?.attemptsMade ?? "?"} failed for ${job?.data.mediaId}: ${error.message}`);
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
    void markScanAbandoned(db, job.data.mediaId).catch((e: unknown) => console.error("[media-scan] could not mark abandoned", e));
  }
});

const aiWorker = new Worker<AiPlanJobData>(
  QUEUE_NAMES.aiPlanner,
  (job) =>
    processAiPlan(
      {
        db,
        results: store,
        metrics,
        llm: env.AI_API_KEY ? { baseUrl: env.AI_BASE_URL, apiKey: env.AI_API_KEY, model: env.AI_MODEL } : null,
        fetch: (input, init) => fetch(input, init),
      },
      job.data,
    ).then((plan) => ({ generatedBy: plan.generatedBy })),
  { connection, concurrency: 2 },
);
aiWorker.on("failed", (job, error) => console.error(`[ai-planner] job ${job?.id} failed: ${error.message}`));

const trendingQueue = new Queue<TrendingSyncJobData>(QUEUE_NAMES.trendingSync, { connection });
await trendingQueue.upsertJobScheduler(
  "trending-sync-every-15m",
  { every: TRENDING_SYNC_EVERY_MS },
  { name: "sync", data: { reason: "scheduled" }, opts: { removeOnComplete: 50, removeOnFail: 50 } },
);
const trendingWorker = new Worker<TrendingSyncJobData>(QUEUE_NAMES.trendingSync, (job) => processTrendingSync({ db, cache: store }, job.data), {
  connection,
  concurrency: 1,
});
trendingWorker.on("failed", (job, error) => console.error(`[trending-sync] job ${job?.id} failed: ${error.message}`));

// Gauges: queue backlog and clamd liveness, sampled every 15 s.
const mediaQueue = new Queue(QUEUE_NAMES.mediaScan, { connection });
const aiQueue = new Queue(QUEUE_NAMES.aiPlanner, { connection });
async function sample() {
  try {
    for (const [name, queue] of [
      [QUEUE_NAMES.mediaScan, mediaQueue],
      [QUEUE_NAMES.aiPlanner, aiQueue],
    ] as const) {
      const counts = await queue.getJobCounts("waiting", "delayed");
      metrics.setQueueWaiting(name, (counts.waiting ?? 0) + (counts.delayed ?? 0));
    }
  } catch (error) {
    console.error("[worker] queue sampling failed", error);
  }
  metrics.setClamavUp(env.clamavBypass ? true : await pingClamd(clamd));
}
void sample();
const sampler = setInterval(() => void sample(), 15_000);

console.log(`[worker] consuming ${Object.values(QUEUE_NAMES).join(", ")} (clamd ${clamd.host}:${clamd.port}, LLM ${env.AI_API_KEY ? env.AI_MODEL : "off → heuristic"})`);

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] ${signal} received, finishing active jobs…`);
  clearInterval(sampler);
  const force = setTimeout(() => process.exit(1), 30_000);
  try {
    await Promise.all([mediaScanWorker.close(), aiWorker.close(), trendingWorker.close()]);
    await Promise.all([trendingQueue.close(), mediaQueue.close(), aiQueue.close()]);
    await connection.quit();
    await closeDb();
    await metrics.shutdown();
  } finally {
    clearTimeout(force);
    process.exit(0);
  }
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
