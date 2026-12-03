import type { AIPlanRequest, PlaceCategory } from "@tourism/shared";

/** An approved place the planner may use — always loaded from PostgreSQL. */
export interface PlannerCandidate {
  id: string;
  nameTh: string;
  category: PlaceCategory;
  latitude: number;
  longitude: number;
  estimatedCostMin: number;
  estimatedCostMax: number;
  openingHours: string | null;
  tags: string[];
  popularityScore: number;
  tripInclusionsCount: number;
  /** false when pulled in from a neighbouring province because the target had too few places. */
  inProvince: boolean;
}

export interface PlannerContext {
  jobId: string;
  request: AIPlanRequest;
  province: { id: number; slug: string; nameTh: string; centerLat: number; centerLng: number };
  candidates: PlannerCandidate[];
  community: {
    /** Public trips in this province with a recorded budget. */
    tripsCount: number;
    /** Average total spend per day of those trips (THB, whole group). */
    avgDailyBudgetThb: number | null;
  };
  now: Date;
}
