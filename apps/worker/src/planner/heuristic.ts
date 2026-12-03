/**
 * Deterministic trip planner. Used when no LLM is configured, when the LLM call
 * fails, or when its answer does not validate. Same input → same plan.
 *
 *  1. Score approved places: popularity + style match + how often the community
 *     included them in real trips.
 *  2. Pick 2 attractions per day, order them as a nearest-neighbour tour from the
 *     province centre and cut the tour into days, so each day stays local.
 *  3. Add the closest unused restaurant at midday and a café/restaurant in the
 *     evening, then size the budget from the places' real cost ranges.
 */
import {
  ATTRACTION_CATEGORIES,
  CATEGORY_BY_CODE,
  formatDuration,
  haversineKm,
  type AIPlanBudget,
  type AIPlanDay,
  type AIPlanResultDTO,
  type AIPlanStop,
  type BudgetTier,
  type PlaceCategory,
  type TimeSlot,
} from "@tourism/shared";
import type { PlannerCandidate, PlannerContext } from "./types";

export const ATTRACTIONS_PER_DAY = 2;

/** THB. Food per person per day; transport per vehicle per day; fallback stay per room per night. */
export const TIER_RATES: Record<BudgetTier, { foodPerPersonDay: number; transportPerVehicleDay: number; stayPerRoomNight: number }> = {
  budget: { foodPerPersonDay: 350, transportPerVehicleDay: 300, stayPerRoomNight: 600 },
  standard: { foodPerPersonDay: 600, transportPerVehicleDay: 600, stayPerRoomNight: 1200 },
  comfort: { foodPerPersonDay: 1100, transportPerVehicleDay: 1200, stayPerRoomNight: 2500 },
};

const mid = (p: Pick<PlannerCandidate, "estimatedCostMin" | "estimatedCostMax">) =>
  Math.round((p.estimatedCostMin + p.estimatedCostMax) / 2);

export function candidateScore(p: PlannerCandidate, styles: readonly PlaceCategory[]): number {
  return p.popularityScore + 4 * p.tripInclusionsCount + (styles.includes(p.category) ? 10 : 0) + (p.inProvince ? 3 : 0);
}

function byScore(styles: readonly PlaceCategory[]) {
  return (a: PlannerCandidate, b: PlannerCandidate) =>
    candidateScore(b, styles) - candidateScore(a, styles) || a.nameTh.localeCompare(b.nameTh, "th") || a.id.localeCompare(b.id);
}

/** Greedy nearest-neighbour ordering starting from a point. */
export function nearestNeighbourTour<T extends { latitude: number; longitude: number; id: string }>(start: { lat: number; lng: number }, points: T[]): T[] {
  const remaining = [...points];
  const tour: T[] = [];
  let cursor = start;
  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    remaining.forEach((p, i) => {
      const d = haversineKm(cursor.lat, cursor.lng, p.latitude, p.longitude);
      if (d < bestDistance - 1e-9 || (Math.abs(d - bestDistance) <= 1e-9 && p.id < remaining[bestIndex]!.id)) {
        bestDistance = d;
        bestIndex = i;
      }
    });
    const [next] = remaining.splice(bestIndex, 1);
    tour.push(next!);
    cursor = { lat: next!.latitude, lng: next!.longitude };
  }
  return tour;
}

function nearestUnused(pool: PlannerCandidate[], used: Set<string>, near: { lat: number; lng: number }): PlannerCandidate | null {
  let best: PlannerCandidate | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const p of pool) {
    if (used.has(p.id)) continue;
    const d = haversineKm(near.lat, near.lng, p.latitude, p.longitude);
    if (d < bestDistance) {
      best = p;
      bestDistance = d;
    }
  }
  return best;
}

function noteFor(slot: TimeSlot, place: PlannerCandidate, previous: PlannerCandidate | null): string {
  const parts: string[] = [];
  const kind = CATEGORY_BY_CODE[place.category].kind;
  if (slot === "morning" && kind === "attraction") parts.push("ออกเดินทางช่วงเช้า อากาศดีและคนยังไม่เยอะ");
  else if (slot === "midday") parts.push("พักกินมื้อกลางวัน");
  else if (slot === "afternoon" && kind === "attraction") parts.push("เที่ยวต่อช่วงบ่าย");
  else if (slot === "evening") parts.push(place.category === "cafe" ? "ปิดท้ายวันที่คาเฟ่" : "มื้อเย็นปิดท้ายวัน");
  if (previous) parts.push(`ห่างจาก${previous.nameTh}ประมาณ ${haversineKm(previous.latitude, previous.longitude, place.latitude, place.longitude).toFixed(1)} กม.`);
  if (place.openingHours) parts.push(`เวลาเปิด ${place.openingHours}`);
  return parts.join(" · ");
}

export function chooseAccommodation(candidates: PlannerCandidate[], tier: BudgetTier, near: { lat: number; lng: number }): PlannerCandidate | null {
  const stays = candidates.filter((c) => c.category === "accommodation");
  if (stays.length === 0) return null;
  const target = TIER_RATES[tier].stayPerRoomNight;
  return [...stays].sort((a, b) => {
    const fit = Math.abs(mid(a) - target) - Math.abs(mid(b) - target);
    if (fit !== 0) return fit;
    const da = haversineKm(near.lat, near.lng, a.latitude, a.longitude);
    const db = haversineKm(near.lat, near.lng, b.latitude, b.longitude);
    return da - db || a.id.localeCompare(b.id);
  })[0]!;
}

/** Nightly room rate drawn from the accommodation's own price range for the chosen tier. */
export function nightlyRate(stay: PlannerCandidate | null, tier: BudgetTier): number {
  if (!stay || stay.estimatedCostMax <= 0) return TIER_RATES[tier].stayPerRoomNight;
  if (tier === "budget") return stay.estimatedCostMin || mid(stay);
  if (tier === "comfort") return stay.estimatedCostMax;
  return mid(stay);
}

export function estimateBudget(
  ctx: Pick<PlannerContext, "request" | "community">,
  days: AIPlanDay[],
  stay: PlannerCandidate | null,
): AIPlanBudget {
  const { groupSize, budgetTier, nightsCount } = ctx.request;
  const rates = TIER_RATES[budgetTier];
  const dayCount = days.length;
  const stops = days.flatMap((d) => d.stops);
  const activities = stops
    .filter((s) => CATEGORY_BY_CODE[s.category].kind === "attraction")
    .reduce((sum, s) => sum + s.estimatedCostThb, 0);
  const mealStops = stops.filter((s) => CATEGORY_BY_CODE[s.category].kind === "food").reduce((sum, s) => sum + s.estimatedCostThb, 0);
  const food = Math.max(rates.foodPerPersonDay * groupSize * dayCount, mealStops);
  const rooms = Math.ceil(groupSize / 2);
  const stayCost = nightsCount * rooms * nightlyRate(stay, budgetTier);
  const vehicles = Math.ceil(groupSize / 4);
  const transport = rates.transportPerVehicleDay * vehicles * dayCount;
  const other = Math.round((activities + food + stayCost + transport) * 0.05);
  const total = activities + food + stayCost + transport + other;
  return {
    stay: stayCost,
    food,
    activities,
    transport,
    other,
    totalEstimatedThb: total,
    perPersonThb: Math.round(total / groupSize),
    basedOnCommunityTripsCount: ctx.community.tripsCount,
    communityAvgDailyBudgetThb: ctx.community.avgDailyBudgetThb,
  };
}

export function stop(place: PlannerCandidate, dayNumber: number, sortOrder: number, timeSlot: TimeSlot, noteTh: string, groupSize: number): AIPlanStop {
  return {
    placeId: place.id,
    placeNameTh: place.nameTh,
    category: place.category,
    dayNumber,
    sortOrder,
    timeSlot,
    estimatedCostThb: mid(place) * groupSize,
    noteTh,
  };
}

export function budgetWarnings(ctx: Pick<PlannerContext, "community" | "request">, budget: AIPlanBudget, days: number): string[] {
  const avg = ctx.community.avgDailyBudgetThb;
  if (!avg || ctx.community.tripsCount === 0) return [];
  const planDaily = budget.totalEstimatedThb / Math.max(days, 1);
  const ratio = planDaily / avg;
  if (ratio > 1.6) return [`งบต่อวันของแผนนี้สูงกว่าค่าเฉลี่ยทริปชุมชนในจังหวัด (${avg.toLocaleString("th-TH")} บาท/วัน/ทริป) ค่อนข้างมาก`];
  if (ratio < 0.4) return [`งบต่อวันของแผนนี้ต่ำกว่าค่าเฉลี่ยทริปชุมชนในจังหวัด (${avg.toLocaleString("th-TH")} บาท/วัน/ทริป) ค่อนข้างมาก`];
  return [];
}

export function styleLabel(styles: readonly PlaceCategory[]): string {
  return styles.map((s) => CATEGORY_BY_CODE[s].labelTh).join(" + ");
}

export function buildHeuristicPlan(ctx: PlannerContext): AIPlanResultDTO {
  const { request, province } = ctx;
  const styles = request.styles;
  const centre = { lat: province.centerLat, lng: province.centerLng };
  const warnings: string[] = [];

  // Style matches score +10, so they come first; other attractions only fill gaps.
  const attractionPool = ctx.candidates.filter((c) => ATTRACTION_CATEGORIES.includes(c.category)).sort(byScore(styles));
  const needed = request.daysCount * ATTRACTIONS_PER_DAY;
  const chosen = attractionPool.slice(0, needed);
  if (chosen.length < needed) warnings.push("สถานที่ท่องเที่ยวในฐานข้อมูลของจังหวัดนี้ยังมีไม่มาก บางวันจึงมีจุดแวะน้อยกว่าปกติ");
  if (chosen.some((c) => !c.inProvince)) warnings.push("มีบางจุดอยู่ในจังหวัดใกล้เคียง เพราะสถานที่ในจังหวัดนี้ยังมีจำกัด");

  const tour = nearestNeighbourTour(centre, chosen);
  const used = new Set(tour.map((p) => p.id));
  const restaurants = ctx.candidates.filter((c) => c.category === "restaurant").sort(byScore(styles));
  const evening = ctx.candidates
    .filter((c) => (styles.includes("cafe") ? c.category === "cafe" : c.category === "restaurant" || c.category === "cafe"))
    .sort(byScore(styles));

  const days: AIPlanDay[] = [];
  for (let d = 0; d < request.daysCount; d++) {
    const dayNumber = d + 1;
    const dayAttractions = tour.slice(d * ATTRACTIONS_PER_DAY, (d + 1) * ATTRACTIONS_PER_DAY);
    const anchor = dayAttractions[0] ?? dayAttractions[1];
    const near = anchor ? { lat: anchor.latitude, lng: anchor.longitude } : centre;
    const slots: [TimeSlot, PlannerCandidate | null][] = [
      ["morning", dayAttractions[0] ?? null],
      ["midday", nearestUnused(restaurants, used, near)],
    ];
    const lunch = slots[1]![1];
    if (lunch) used.add(lunch.id);
    slots.push(["afternoon", dayAttractions[1] ?? null]);
    const last = dayAttractions[1] ?? dayAttractions[0];
    const dinner = nearestUnused(evening, used, last ? { lat: last.latitude, lng: last.longitude } : near);
    if (dinner) used.add(dinner.id);
    slots.push(["evening", dinner]);

    const stops: AIPlanStop[] = [];
    let previous: PlannerCandidate | null = null;
    for (const [slot, place] of slots) {
      if (!place) continue;
      stops.push(stop(place, dayNumber, stops.length, slot, noteFor(slot, place, previous), request.groupSize));
      previous = place;
    }
    const headline = dayAttractions.map((p) => p.nameTh).join(" & ");
    days.push({ dayNumber, titleTh: headline ? `วันที่ ${dayNumber}: ${headline}` : `วันที่ ${dayNumber}: เที่ยวในตัวเมือง${province.nameTh}`, stops });
  }

  const stay = request.nightsCount > 0 ? chooseAccommodation(ctx.candidates, request.budgetTier, centre) : null;
  if (request.nightsCount > 0 && !stay) warnings.push("ยังไม่มีข้อมูลที่พักในจังหวัดนี้ ค่าที่พักประเมินจากระดับงบที่เลือก");
  const budget = estimateBudget(ctx, days, stay);
  warnings.push(...budgetWarnings(ctx, budget, days.length));
  const totalStops = days.reduce((sum, d) => sum + d.stops.length, 0);

  return {
    jobId: ctx.jobId,
    province: { id: province.id, slug: province.slug, nameTh: province.nameTh },
    titleTh: `${province.nameTh} ${formatDuration(request.daysCount, request.nightsCount)} สาย${styleLabel(styles)}`,
    summaryTh:
      `แผนเที่ยว${province.nameTh} ${formatDuration(request.daysCount, request.nightsCount)} สำหรับ ${request.groupSize} คน ` +
      `รวม ${totalStops} จุดแวะจากสถานที่ที่ได้รับการตรวจสอบในฐานข้อมูล จัดลำดับให้แต่ละวันอยู่ใกล้กันเพื่อลดเวลาเดินทาง` +
      (ctx.community.tripsCount > 0 ? ` และเทียบงบกับทริปจริงของชุมชน ${ctx.community.tripsCount} ทริป` : ""),
    days,
    accommodation: stay ? { placeId: stay.id, nameTh: stay.nameTh, nightlyCostThb: nightlyRate(stay, request.budgetTier) } : null,
    budget,
    generatedBy: "heuristic",
    model: null,
    warnings,
    createdAt: ctx.now.toISOString(),
    request,
  };
}
