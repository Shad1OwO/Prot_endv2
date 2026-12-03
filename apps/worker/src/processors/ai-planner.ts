import {
  and,
  desc,
  eq,
  isNotNull,
  ne,
  places,
  provinces,
  sql,
  tripProvinces,
  trips,
  withinRadiusSql,
  type Database,
} from "@tourism/db";
import { AI_PLAN_TTL_SECONDS, ATTRACTION_CATEGORIES, aiPlanRedisKey, aiPlanResultSchema, type AIPlanResultDTO, type AiPlanJobData } from "@tourism/shared";
import type { ResultStore } from "../lib/redis";
import type { WorkerMetrics } from "../lib/telemetry";
import { ATTRACTIONS_PER_DAY, buildHeuristicPlan } from "../planner/heuristic";
import { planWithLlm, type Fetcher, type LlmConfig } from "../planner/llm";
import type { PlannerCandidate, PlannerContext } from "../planner/types";

/** Radius used to borrow places from neighbouring provinces when the target has too few. */
export const NEIGHBOUR_RADIUS_KM = 80;

const candidateFields = {
  id: places.id,
  nameTh: places.nameTh,
  category: places.category,
  latitude: places.latitude,
  longitude: places.longitude,
  estimatedCostMin: places.estimatedCostMin,
  estimatedCostMax: places.estimatedCostMax,
  openingHours: places.openingHours,
  tags: places.tags,
  popularityScore: places.popularityScore,
  tripInclusionsCount: places.tripInclusionsCount,
  provinceId: places.provinceId,
};

export async function loadPlannerContext(db: Database, data: AiPlanJobData, now = new Date()): Promise<PlannerContext | null> {
  const [province] = await db
    .select({ id: provinces.id, slug: provinces.slug, nameTh: provinces.nameTh, centerLat: provinces.centerLat, centerLng: provinces.centerLng })
    .from(provinces)
    .where(eq(provinces.slug, data.request.provinceSlug))
    .limit(1);
  if (!province) return null;

  const own = await db
    .select(candidateFields)
    .from(places)
    .where(and(eq(places.provinceId, province.id), eq(places.status, "approved")))
    .orderBy(desc(places.popularityScore))
    .limit(150);
  let rows = own;
  const attractions = own.filter((p) => ATTRACTION_CATEGORIES.includes(p.category)).length;
  if (attractions < data.request.daysCount * ATTRACTIONS_PER_DAY) {
    const nearby = await db
      .select(candidateFields)
      .from(places)
      .where(
        and(
          eq(places.status, "approved"),
          ne(places.provinceId, province.id),
          withinRadiusSql(province.centerLat, province.centerLng, NEIGHBOUR_RADIUS_KM),
        ),
      )
      .orderBy(desc(places.popularityScore))
      .limit(40);
    rows = [...own, ...nearby];
  }

  const touches = sql`(${trips.primaryProvinceId} = ${province.id} OR EXISTS (SELECT 1 FROM ${tripProvinces} WHERE ${tripProvinces.tripId} = ${trips.id} AND ${tripProvinces.provinceId} = ${province.id}))`;
  const [community] = await db
    .select({
      tripsCount: sql<number>`count(*)::int`,
      avgDaily: sql<number | null>`round(avg(${trips.totalBudget}::numeric / greatest(${trips.daysCount}, 1)))::int`,
    })
    .from(trips)
    .where(and(eq(trips.visibility, "public"), isNotNull(trips.totalBudget), touches));

  const candidates: PlannerCandidate[] = rows.map((r) => ({
    id: r.id,
    nameTh: r.nameTh,
    category: r.category,
    latitude: r.latitude,
    longitude: r.longitude,
    estimatedCostMin: r.estimatedCostMin,
    estimatedCostMax: r.estimatedCostMax,
    openingHours: r.openingHours,
    tags: r.tags,
    popularityScore: r.popularityScore,
    tripInclusionsCount: r.tripInclusionsCount,
    inProvince: r.provinceId === province.id,
  }));

  return {
    jobId: data.jobId,
    request: data.request,
    province,
    candidates,
    community: {
      tripsCount: Number(community?.tripsCount ?? 0),
      avgDailyBudgetThb: community?.avgDaily === null || community?.avgDaily === undefined ? null : Number(community.avgDaily),
    },
    now,
  };
}

export interface AiPlannerDeps {
  db: Database;
  results: ResultStore;
  metrics: WorkerMetrics;
  llm: LlmConfig | null;
  fetch: Fetcher;
}

/** Produces a plan (LLM first when configured, heuristic otherwise) and stores it for 30 minutes. */
export async function processAiPlan(deps: AiPlannerDeps, data: AiPlanJobData): Promise<AIPlanResultDTO> {
  const ctx = await loadPlannerContext(deps.db, data);
  if (!ctx) throw new Error(`unknown province ${data.request.provinceSlug}`);
  if (ctx.candidates.length === 0) throw new Error("ยังไม่มีสถานที่ที่อนุมัติแล้วในจังหวัดนี้");

  let plan: AIPlanResultDTO | null = null;
  if (deps.llm) {
    try {
      plan = await planWithLlm(ctx, deps.llm, deps.fetch);
    } catch (error) {
      console.warn(`[ai-planner] LLM plan rejected, using heuristic: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  plan ??= buildHeuristicPlan(ctx);
  const valid = aiPlanResultSchema.parse(plan);
  const stored: AIPlanResultDTO = { ...valid, request: data.request };
  await deps.results.setEx(aiPlanRedisKey(data.jobId), JSON.stringify(stored), AI_PLAN_TTL_SECONDS);
  deps.metrics.aiPlanGenerated(stored.generatedBy);
  return stored;
}
