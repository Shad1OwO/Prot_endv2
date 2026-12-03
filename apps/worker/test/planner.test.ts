import { describe, expect, test } from "bun:test";
import { aiPlanResultSchema, type AIPlanRequest, type PlaceCategory } from "@tourism/shared";
import { buildHeuristicPlan } from "../src/planner/heuristic";
import { LlmPlanError, extractJson, groundLlmPlan, planWithLlm, promptCandidates } from "../src/planner/llm";
import type { PlannerCandidate, PlannerContext } from "../src/planner/types";

let seq = 0;
function place(category: PlaceCategory, lat: number, lng: number, extra: Partial<PlannerCandidate> = {}): PlannerCandidate {
  seq++;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    nameTh: `${category}-${seq}`,
    category,
    latitude: lat,
    longitude: lng,
    estimatedCostMin: 100,
    estimatedCostMax: 300,
    openingHours: null,
    tags: [],
    popularityScore: 10 - (seq % 7),
    tripInclusionsCount: seq % 3,
    inProvince: true,
    ...extra,
  };
}

// Chiang Mai-ish: two clusters ~ 30 km apart.
const CANDIDATES: PlannerCandidate[] = [
  place("nature", 18.80, 98.92),
  place("nature", 18.81, 98.93),
  place("culture", 18.79, 98.99),
  place("culture", 18.78, 98.98),
  place("cafe", 18.80, 98.97),
  place("cafe", 18.79, 98.96),
  place("cafe", 18.58, 98.88),
  place("nature", 18.59, 98.87),
  place("nature", 18.60, 98.89),
  place("restaurant", 18.79, 98.98, { estimatedCostMin: 80, estimatedCostMax: 200 }),
  place("restaurant", 18.80, 98.95),
  place("restaurant", 18.59, 98.88),
  place("accommodation", 18.79, 98.99, { estimatedCostMin: 900, estimatedCostMax: 1800 }),
  place("accommodation", 18.80, 98.98, { estimatedCostMin: 3000, estimatedCostMax: 6000 }),
];

function ctx(request: Partial<AIPlanRequest> = {}, candidates = CANDIDATES): PlannerContext {
  return {
    jobId: "job-1",
    request: { provinceSlug: "chiang-mai", daysCount: 3, nightsCount: 2, styles: ["cafe", "nature"], groupSize: 2, budgetTier: "standard", ...request },
    province: { id: 1, slug: "chiang-mai", nameTh: "เชียงใหม่", centerLat: 18.79, centerLng: 98.98 },
    candidates,
    community: { tripsCount: 3, avgDailyBudgetThb: 2500 },
    now: new Date("2026-12-01T00:00:00Z"),
  };
}

describe("heuristic planner", () => {
  test("output matches the shared AIPlanResult schema", () => {
    const plan = buildHeuristicPlan(ctx());
    expect(aiPlanResultSchema.safeParse(plan).success).toBe(true);
    expect(plan.generatedBy).toBe("heuristic");
    expect(plan.days).toHaveLength(3);
  });

  test("only database places, never repeated, never the hotel as a stop", () => {
    const plan = buildHeuristicPlan(ctx());
    const ids = plan.days.flatMap((d) => d.stops.map((s) => s.placeId));
    const known = new Set(CANDIDATES.map((c) => c.id));
    expect(ids.every((id) => known.has(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plan.days.flatMap((d) => d.stops).some((s) => s.category === "accommodation")).toBe(false);
  });

  test("budget lines add up to the total and per-person is total / group", () => {
    const plan = buildHeuristicPlan(ctx({ groupSize: 3 }));
    const b = plan.budget;
    expect(b.stay + b.food + b.activities + b.transport + b.other).toBe(b.totalEstimatedThb);
    expect(b.perPersonThb).toBe(Math.round(b.totalEstimatedThb / 3));
    expect(b.basedOnCommunityTripsCount).toBe(3);
    // 2 nights × 2 rooms at the standard-tier hotel's mid price (1,350).
    expect(b.stay).toBe(2 * 2 * 1350);
  });

  test("tier changes the hotel price drawn from its real range", () => {
    // Same hotel (closest to each tier's target rate): its min, mid and max price.
    expect(buildHeuristicPlan(ctx({ budgetTier: "budget" })).accommodation?.nightlyCostThb).toBe(900);
    expect(buildHeuristicPlan(ctx({ budgetTier: "standard" })).accommodation?.nightlyCostThb).toBe(1350);
    expect(buildHeuristicPlan(ctx({ budgetTier: "comfort" })).accommodation?.nightlyCostThb).toBe(1800);
  });

  test("a day trip has no accommodation", () => {
    const plan = buildHeuristicPlan(ctx({ daysCount: 1, nightsCount: 0 }));
    expect(plan.accommodation).toBeNull();
    expect(plan.budget.stay).toBe(0);
  });

  test("deterministic: same input, same plan", () => {
    expect(JSON.stringify(buildHeuristicPlan(ctx()))).toBe(JSON.stringify(buildHeuristicPlan(ctx())));
  });

  test("days stay geographically compact", () => {
    const plan = buildHeuristicPlan(ctx());
    const byId = new Map(CANDIDATES.map((c) => [c.id, c]));
    for (const day of plan.days) {
      const lats = day.stops.map((s) => byId.get(s.placeId)!.latitude);
      expect(Math.max(...lats) - Math.min(...lats)).toBeLessThan(0.15);
    }
  });

  test("warns instead of inventing places when the database is thin", () => {
    const plan = buildHeuristicPlan(ctx({ daysCount: 5, nightsCount: 4 }, CANDIDATES.slice(0, 3)));
    expect(plan.warnings.join(" ")).toContain("มีไม่มาก");
    expect(aiPlanResultSchema.safeParse(plan).success).toBe(true);
  });
});

describe("LLM grounding", () => {
  const c = ctx({ daysCount: 2, nightsCount: 1 });
  const candidates = promptCandidates(c);
  const [a, b, d] = candidates.filter((x) => x.category !== "accommodation");

  test("valid answer is grounded: categories and prices come from the DB, not the model", () => {
    const plan = groundLlmPlan(
      {
        titleTh: "เชียงใหม่ 2 วัน 1 คืน",
        summaryTh: "เที่ยวคาเฟ่และธรรมชาติแบบสบาย ๆ",
        accommodationPlaceId: null,
        days: [
          { dayNumber: 1, titleTh: "วันแรก", stops: [{ placeId: a!.id, timeSlot: "morning", noteTh: "เช้า" }, { placeId: b!.id, timeSlot: "afternoon", noteTh: "" }] },
          { dayNumber: 2, titleTh: "วันสอง", stops: [{ placeId: d!.id, timeSlot: "morning", noteTh: "" }] },
        ],
      },
      c,
      candidates,
      "test-model",
    );
    expect(plan.generatedBy).toBe("llm");
    expect(plan.days[0]!.stops[0]!.category).toBe(a!.category);
    expect(plan.days[0]!.stops[0]!.estimatedCostThb).toBe(((a!.estimatedCostMin + a!.estimatedCostMax) / 2) * 2);
    expect(plan.accommodation?.placeId).toBeDefined();
    expect(aiPlanResultSchema.safeParse(plan).success).toBe(true);
  });

  test("hallucinated ids are dropped and reported", () => {
    const plan = groundLlmPlan(
      {
        titleTh: "เชียงใหม่",
        summaryTh: "สรุปแผนการเดินทาง",
        days: [
          { dayNumber: 1, titleTh: "1", stops: [{ placeId: a!.id, timeSlot: "morning" }, { placeId: "made-up-place", timeSlot: "midday" }] },
          { dayNumber: 2, titleTh: "2", stops: [{ placeId: b!.id, timeSlot: "morning" }, { placeId: a!.id, timeSlot: "evening" }] },
        ],
      },
      c,
      candidates,
      "test-model",
    );
    expect(plan.days.flatMap((x) => x.stops.map((s) => s.placeId))).toEqual([a!.id, b!.id]);
    expect(plan.warnings.join(" ")).toContain("2 จุด");
  });

  test("wrong day count or an all-invalid day is rejected", () => {
    const oneDay = { titleTh: "abc", summaryTh: "สรุปแผนการเดินทาง", days: [{ dayNumber: 1, titleTh: "1", stops: [{ placeId: a!.id, timeSlot: "morning" }] }] };
    expect(() => groundLlmPlan(oneDay, c, candidates, "m")).toThrow(LlmPlanError);
    const ghostDay = {
      ...oneDay,
      days: [...oneDay.days, { dayNumber: 2, titleTh: "2", stops: [{ placeId: "ghost", timeSlot: "morning" }] }],
    };
    expect(() => groundLlmPlan(ghostDay, c, candidates, "m")).toThrow(LlmPlanError);
    expect(() => groundLlmPlan({ nonsense: true }, c, candidates, "m")).toThrow(LlmPlanError);
  });

  test("JSON in markdown fences is accepted; prose is not", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => extractJson("Here is your plan!")).toThrow(LlmPlanError);
  });

  test("planWithLlm sends only DB places to an OpenAI-compatible endpoint", async () => {
    let sentBody = "";
    const fetcher = async (_url: string, init?: RequestInit) => {
      sentBody = String(init?.body);
      const content = JSON.stringify({
        titleTh: "แผนจากโมเดล",
        summaryTh: "สรุปแผนจากโมเดลทดสอบ",
        days: [
          { dayNumber: 1, titleTh: "1", stops: [{ placeId: a!.id, timeSlot: "morning", noteTh: "" }] },
          { dayNumber: 2, titleTh: "2", stops: [{ placeId: b!.id, timeSlot: "morning", noteTh: "" }] },
        ],
      });
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    };
    const plan = await planWithLlm(c, { baseUrl: "https://llm.test/v1", apiKey: "k", model: "m" }, fetcher);
    expect(plan.titleTh).toBe("แผนจากโมเดล");
    const body = JSON.parse(sentBody) as { messages: { content: string }[]; response_format: { type: string } };
    expect(body.response_format.type).toBe("json_object");
    for (const cand of candidates) expect(body.messages[1]!.content).toContain(cand.id);
  });

  test("an LLM outage surfaces as an error the processor can fall back from", async () => {
    const down = async () => new Response("upstream error", { status: 503 });
    await expect(planWithLlm(c, { baseUrl: "https://llm.test", apiKey: "k", model: "m" }, down)).rejects.toBeInstanceOf(LlmPlanError);
  });
});
