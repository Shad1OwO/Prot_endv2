import { z } from "zod";
import { categorySchema } from "./common";
import type { AIPlanRequest } from "./requests";

export const TIME_SLOTS = ["morning", "midday", "afternoon", "evening"] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];
export const TIME_SLOT_LABELS_TH: Record<TimeSlot, string> = {
  morning: "เช้า",
  midday: "กลางวัน",
  afternoon: "บ่าย",
  evening: "เย็น",
};

export const aiPlanStopSchema = z.object({
  placeId: z.uuid(),
  placeNameTh: z.string(),
  category: categorySchema,
  dayNumber: z.number().int().min(1),
  sortOrder: z.number().int().min(0),
  timeSlot: z.enum(TIME_SLOTS),
  estimatedCostThb: z.number().int().min(0),
  noteTh: z.string(),
});
export type AIPlanStop = z.infer<typeof aiPlanStopSchema>;

export const aiPlanDaySchema = z.object({
  dayNumber: z.number().int().min(1),
  titleTh: z.string(),
  stops: z.array(aiPlanStopSchema),
});
export type AIPlanDay = z.infer<typeof aiPlanDaySchema>;

export const aiPlanBudgetSchema = z.object({
  stay: z.number().int().min(0),
  food: z.number().int().min(0),
  activities: z.number().int().min(0),
  transport: z.number().int().min(0),
  other: z.number().int().min(0),
  totalEstimatedThb: z.number().int().min(0),
  perPersonThb: z.number().int().min(0),
  basedOnCommunityTripsCount: z.number().int().min(0),
  communityAvgDailyBudgetThb: z.number().int().min(0).nullable(),
});
export type AIPlanBudget = z.infer<typeof aiPlanBudgetSchema>;

export const aiPlanResultSchema = z.object({
  jobId: z.string(),
  province: z.object({ id: z.number().int(), slug: z.string(), nameTh: z.string() }),
  titleTh: z.string(),
  summaryTh: z.string(),
  days: z.array(aiPlanDaySchema).min(1),
  accommodation: z
    .object({ placeId: z.uuid().nullable(), nameTh: z.string(), nightlyCostThb: z.number().int().min(0) })
    .nullable(),
  budget: aiPlanBudgetSchema,
  generatedBy: z.enum(["llm", "heuristic"]),
  model: z.string().nullable(),
  warnings: z.array(z.string()),
  createdAt: z.string(),
});
export type AIPlanResultDTO = z.infer<typeof aiPlanResultSchema> & { request: AIPlanRequest };

export const AI_JOB_STATUSES = ["queued", "processing", "completed", "failed"] as const;
export type AIPlanJobStatus = (typeof AI_JOB_STATUSES)[number];

export interface AIPlanStatusDTO {
  jobId: string;
  status: AIPlanJobStatus;
  result?: AIPlanResultDTO;
  error?: string;
}

/** Redis key for a finished plan (TTL 30 min). Shared by api + worker. */
export const aiPlanRedisKey = (jobId: string) => `ai:plan:${jobId}`;
export const AI_PLAN_TTL_SECONDS = 30 * 60;
