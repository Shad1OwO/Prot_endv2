import { Elysia } from "elysia";
import { z } from "zod";
import {
  PROVINCE_BY_SLUG,
  aiPlanRedisKey,
  aiPlanRequestSchema,
  type AIPlanResultDTO,
  type AIPlanStatusDTO,
} from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError } from "../lib/http";
import { AI_PLAN_RATE_LIMIT, hitRateLimit } from "../plugins/rate-limit";
import { rbacPlugin } from "../plugins/rbac";

/**
 * The planner itself runs in apps/worker (LLM grounded on DB places, with a
 * deterministic fallback). The API only rate-limits, enqueues and reports status.
 */
export function aiPlannerRoutes(deps: AppDeps) {
  const { redis, queues, telemetry } = deps;

  return new Elysia({ prefix: "/api/v1/ai" })
    .use(rbacPlugin(deps))
    .post(
      "/plan-trip",
      async ({ body, viewer, ip, set, status }) => {
        const limit = await hitRateLimit(redis, AI_PLAN_RATE_LIMIT, ip);
        if (!limit.allowed) {
          telemetry.recordAiPlanRequest("rate_limited");
          set.headers["retry-after"] = String(limit.retryAfterSeconds);
          return status(
            429,
            apiError("rate_limited", `ใช้ผู้ช่วยวางแผนครบ ${AI_PLAN_RATE_LIMIT.limit} ครั้งใน 10 นาทีแล้ว กรุณารอสักครู่`, {
              retryAfterSeconds: limit.retryAfterSeconds,
            }),
          );
        }
        if (!PROVINCE_BY_SLUG.has(body.provinceSlug)) return status(422, apiError("validation_error", "ไม่พบจังหวัดที่เลือก"));
        if (viewer?.banned) return status(403, apiError("account_banned", "บัญชีของคุณถูกระงับการใช้งาน"));

        const jobId = crypto.randomUUID();
        await queues.enqueueAiPlan({ jobId, request: body, requestedByUserId: viewer?.userId ?? null });
        telemetry.recordAiPlanRequest("accepted");
        return status(202, { jobId });
      },
      { body: aiPlanRequestSchema },
    )
    .get(
      "/plan-trip/:jobId",
      async ({ params, status }) => {
        const stored = await redis.get(aiPlanRedisKey(params.jobId));
        if (stored) return { jobId: params.jobId, status: "completed", result: JSON.parse(stored) as AIPlanResultDTO } satisfies AIPlanStatusDTO;
        const { state, failedReason } = await queues.aiJobState(params.jobId);
        switch (state) {
          case "missing":
            return status(404, apiError("plan_not_found", "ไม่พบงานวางแผนนี้ หรือหมดอายุแล้ว"));
          case "failed":
            return { jobId: params.jobId, status: "failed", error: failedReason ?? "ไม่สามารถสร้างแผนได้" } satisfies AIPlanStatusDTO;
          case "completed":
            // Finished but the 30-minute result already expired.
            return { jobId: params.jobId, status: "failed", error: "แผนหมดอายุแล้ว กรุณาสร้างใหม่" } satisfies AIPlanStatusDTO;
          default:
            return { jobId: params.jobId, status: state } satisfies AIPlanStatusDTO;
        }
      },
      { params: z.object({ jobId: z.uuid() }) },
    );
}
