import { Queue } from "bullmq";
import type { Redis } from "ioredis";
import { QUEUE_NAMES, type AiPlanJobData, type MediaScanJobData } from "@tourism/shared";

export type QueueJobState = "queued" | "processing" | "completed" | "failed" | "missing";

export interface QueueCounts {
  waiting: number;
  active: number;
  failed: number;
}

/** Producer side of the BullMQ queues consumed by apps/worker. */
export interface JobQueues {
  enqueueMediaScan(mediaId: string): Promise<void>;
  enqueueAiPlan(data: AiPlanJobData): Promise<void>;
  aiJobState(jobId: string): Promise<{ state: QueueJobState; failedReason: string | null }>;
  mediaScanCounts(): Promise<QueueCounts>;
  close(): Promise<void>;
}

/** ClamAV may still be loading signatures right after boot: retry for ~40 minutes in total. */
export const MEDIA_SCAN_JOB_OPTIONS = {
  attempts: 8,
  backoff: { type: "exponential" as const, delay: 10_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

export const AI_PLAN_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "fixed" as const, delay: 3_000 },
  removeOnComplete: { age: 3600 },
  removeOnFail: { age: 3600 },
};

export function bullmqQueues(connection: Redis): JobQueues {
  const mediaScan = new Queue<MediaScanJobData>(QUEUE_NAMES.mediaScan, { connection });
  const aiPlanner = new Queue<AiPlanJobData>(QUEUE_NAMES.aiPlanner, { connection });

  return {
    async enqueueMediaScan(mediaId) {
      // A deterministic job id makes a double "complete" call idempotent.
      await mediaScan.add("scan", { mediaId }, { ...MEDIA_SCAN_JOB_OPTIONS, jobId: `scan-${mediaId}` });
    },
    async enqueueAiPlan(data) {
      await aiPlanner.add("plan", data, { ...AI_PLAN_JOB_OPTIONS, jobId: data.jobId });
    },
    async aiJobState(jobId) {
      const job = await aiPlanner.getJob(jobId);
      if (!job) return { state: "missing", failedReason: null };
      const state = await job.getState();
      switch (state) {
        case "active":
          return { state: "processing", failedReason: null };
        case "completed":
          return { state: "completed", failedReason: null };
        case "failed":
          return { state: "failed", failedReason: job.failedReason ?? null };
        case "unknown":
          return { state: "missing", failedReason: null };
        default:
          return { state: "queued", failedReason: null };
      }
    },
    async mediaScanCounts() {
      const counts = await mediaScan.getJobCounts("waiting", "delayed", "active", "failed");
      return {
        waiting: (counts.waiting ?? 0) + (counts.delayed ?? 0),
        active: counts.active ?? 0,
        failed: counts.failed ?? 0,
      };
    },
    async close() {
      await Promise.all([mediaScan.close(), aiPlanner.close()]);
    },
  };
}
