/**
 * LLM planner (any OpenAI-compatible chat-completions endpoint, Gemini by default).
 *
 * Grounding rules:
 *  - the model only sees approved places loaded from PostgreSQL, by id;
 *  - it may only choose ids, order, time slots and write Thai notes/titles;
 *  - every id is checked against the candidate list, prices/categories always
 *    come from the database, and the budget is computed by code, not the model.
 * Anything that fails validation throws, and the caller falls back to the heuristic.
 */
import { z } from "zod";
import {
  CATEGORY_BY_CODE,
  TIME_SLOTS,
  aiPlanResultSchema,
  formatDuration,
  type AIPlanDay,
  type AIPlanResultDTO,
  type AIPlanStop,
} from "@tourism/shared";
import { budgetWarnings, candidateScore, chooseAccommodation, estimateBudget, nightlyRate, stop } from "./heuristic";
import type { PlannerCandidate, PlannerContext } from "./types";

export const MAX_PROMPT_CANDIDATES = 45;

const llmPlanSchema = z.object({
  titleTh: z.string().min(3).max(160),
  summaryTh: z.string().min(10).max(1200),
  accommodationPlaceId: z.string().nullable().optional(),
  days: z
    .array(
      z.object({
        dayNumber: z.number().int().min(1),
        titleTh: z.string().min(1).max(160),
        stops: z
          .array(
            z.object({
              placeId: z.string(),
              timeSlot: z.enum(TIME_SLOTS),
              noteTh: z.string().max(400).default(""),
            }),
          )
          .min(1)
          .max(6),
      }),
    )
    .min(1),
});
export type LlmPlan = z.infer<typeof llmPlanSchema>;

export class LlmPlanError extends Error {}

export function promptCandidates(ctx: PlannerContext): PlannerCandidate[] {
  return [...ctx.candidates]
    .sort((a, b) => candidateScore(b, ctx.request.styles) - candidateScore(a, ctx.request.styles) || a.id.localeCompare(b.id))
    .slice(0, MAX_PROMPT_CANDIDATES);
}

export function buildMessages(ctx: PlannerContext, candidates: PlannerCandidate[]) {
  const r = ctx.request;
  const list = candidates
    .map(
      (c) =>
        `${c.id} | ${c.nameTh} | ${c.category} | ${c.latitude.toFixed(4)},${c.longitude.toFixed(4)} | ` +
        `${c.estimatedCostMin}-${c.estimatedCostMax} บาท | ${c.tags.slice(0, 5).join(", ")}${c.inProvince ? "" : " | จังหวัดใกล้เคียง"}`,
    )
    .join("\n");
  const system =
    "คุณคือผู้ช่วยวางแผนเที่ยวในประเทศไทย ใช้เฉพาะสถานที่จากรายการที่ให้ (อ้างอิงด้วย id เท่านั้น) ห้ามแต่งสถานที่หรือราคาเอง " +
    "จัดแต่ละวันให้จุดแวะอยู่ใกล้กัน มีมื้อกลางวัน และตอบกลับเป็น JSON อย่างเดียว";
  const user = [
    `จังหวัด: ${ctx.province.nameTh}`,
    `ระยะเวลา: ${formatDuration(r.daysCount, r.nightsCount)} (${r.daysCount} วัน)`,
    `สไตล์ที่ชอบ: ${r.styles.map((s) => CATEGORY_BY_CODE[s].labelTh).join(", ")}`,
    `จำนวนคน: ${r.groupSize} · ระดับงบ: ${r.budgetTier}`,
    "",
    "สถานที่ที่เลือกได้ (id | ชื่อ | หมวด | พิกัด | ค่าใช้จ่ายต่อคน | แท็ก):",
    list,
    "",
    `ตอบ JSON รูปแบบ {"titleTh": string, "summaryTh": string, "accommodationPlaceId": string|null, ` +
      `"days": [{"dayNumber": number, "titleTh": string, "stops": [{"placeId": string, "timeSlot": "morning"|"midday"|"afternoon"|"evening", "noteTh": string}]}]}`,
    `ต้องมี ${r.daysCount} วันพอดี วันละ 2-5 จุด ห้ามใช้สถานที่ซ้ำ และ accommodationPlaceId ต้องเป็นที่พัก (accommodation) จากรายการหรือ null`,
  ].join("\n");
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

/** Validates and grounds a raw model answer into a full plan. Throws LlmPlanError when unusable. */
export function groundLlmPlan(raw: unknown, ctx: PlannerContext, candidates: PlannerCandidate[], model: string): AIPlanResultDTO {
  const parsed = llmPlanSchema.safeParse(raw);
  if (!parsed.success) throw new LlmPlanError(`schema: ${parsed.error.issues[0]?.message ?? "invalid"}`);
  const plan = parsed.data;
  if (plan.days.length !== ctx.request.daysCount) {
    throw new LlmPlanError(`expected ${ctx.request.daysCount} days, got ${plan.days.length}`);
  }
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const used = new Set<string>();
  const warnings: string[] = [];
  let dropped = 0;

  const days: AIPlanDay[] = [...plan.days]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((day, index) => {
      const dayNumber = index + 1;
      const stops: AIPlanStop[] = [];
      for (const s of day.stops) {
        const place = byId.get(s.placeId);
        if (!place || used.has(place.id) || place.category === "accommodation") {
          dropped++;
          continue;
        }
        used.add(place.id);
        stops.push(stop(place, dayNumber, stops.length, s.timeSlot, s.noteTh.trim(), ctx.request.groupSize));
      }
      if (stops.length === 0) throw new LlmPlanError(`day ${dayNumber} has no valid stops`);
      return { dayNumber, titleTh: day.titleTh.trim(), stops };
    });
  if (dropped > 0) warnings.push(`ตัดจุดแวะที่ไม่อยู่ในฐานข้อมูลหรือซ้ำออก ${dropped} จุด`);

  let stay: PlannerCandidate | null = null;
  if (ctx.request.nightsCount > 0) {
    const picked = plan.accommodationPlaceId ? byId.get(plan.accommodationPlaceId) : undefined;
    stay =
      picked?.category === "accommodation"
        ? picked
        : chooseAccommodation(ctx.candidates, ctx.request.budgetTier, { lat: ctx.province.centerLat, lng: ctx.province.centerLng });
    if (!stay) warnings.push("ยังไม่มีข้อมูลที่พักในจังหวัดนี้ ค่าที่พักประเมินจากระดับงบที่เลือก");
  }
  const budget = estimateBudget(ctx, days, stay);
  warnings.push(...budgetWarnings(ctx, budget, days.length));

  const result: AIPlanResultDTO = {
    jobId: ctx.jobId,
    province: { id: ctx.province.id, slug: ctx.province.slug, nameTh: ctx.province.nameTh },
    titleTh: plan.titleTh.trim(),
    summaryTh: plan.summaryTh.trim(),
    days,
    accommodation: stay ? { placeId: stay.id, nameTh: stay.nameTh, nightlyCostThb: nightlyRate(stay, ctx.request.budgetTier) } : null,
    budget,
    generatedBy: "llm",
    model,
    warnings,
    createdAt: ctx.now.toISOString(),
    request: ctx.request,
  };
  const check = aiPlanResultSchema.safeParse(result);
  if (!check.success) throw new LlmPlanError(`result: ${check.error.issues[0]?.message ?? "invalid"}`);
  return result;
}

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Strips ```json fences some models add despite response_format. */
export function extractJson(content: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(content);
  const text = (fenced?.[1] ?? content).trim();
  try {
    return JSON.parse(text);
  } catch {
    throw new LlmPlanError("model did not return valid JSON");
  }
}

export async function planWithLlm(ctx: PlannerContext, config: LlmConfig, fetcher: Fetcher): Promise<AIPlanResultDTO> {
  const candidates = promptCandidates(ctx);
  if (candidates.length === 0) throw new LlmPlanError("no candidates");
  const res = await fetcher(`${config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model: config.model,
      messages: buildMessages(ctx, candidates),
      temperature: 0.4,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(config.timeoutMs ?? 45_000),
  });
  if (!res.ok) throw new LlmPlanError(`LLM HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new LlmPlanError("LLM response has no message content");
  return groundLlmPlan(extractJson(content), ctx, candidates, config.model);
}
