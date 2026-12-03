/**
 * Request validation schemas (Zod 4 / Standard Schema) shared by the API (Elysia
 * route validation) and the web forms (client-side validation before submit).
 */
import { z } from "zod";
import {
  categorySchema,
  latitudeSchema,
  longitudeSchema,
  pageQuery,
  regionCodeSchema,
  ROLES,
  thbAmountSchema,
  slugSchema,
  uuidSchema,
} from "./common";
import { MEDIA_ENTITY_TYPES, PLACE_STATUSES, TRIP_VISIBILITIES } from "./dto";

// ---------------------------------------------------------------- uploads
export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const PRESIGN_EXPIRES_SECONDS = 300;

export const MIME_EXTENSION: Record<AllowedImageMime, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const presignBodySchema = z.object({
  entityType: z.enum(MEDIA_ENTITY_TYPES),
  /** Optional for place proposals: the place row may not exist yet. */
  entityId: uuidSchema.optional(),
  fileName: z.string().min(1).max(200),
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES, "ไฟล์ต้องมีขนาดไม่เกิน 8 MB"),
});
export type PresignBody = z.infer<typeof presignBodySchema>;

// ---------------------------------------------------------------- places
const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(12).default([]);

const placeFields = {
  provinceId: z.number().int().min(1),
  districtName: z.string().trim().min(2).max(120),
  nameTh: z.string().trim().min(2).max(200),
  nameEn: z.string().trim().max(200).optional().nullable(),
  category: categorySchema,
  descriptionTh: z.string().trim().min(20, "คำอธิบายควรมีอย่างน้อย 20 ตัวอักษร").max(4000),
  tags: tagsSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  estimatedCostMin: thbAmountSchema.default(0),
  estimatedCostMax: thbAmountSchema.default(0),
  openingHours: z.string().trim().max(200).optional().nullable(),
};

function costRangeOk(v: { estimatedCostMin?: number; estimatedCostMax?: number }): boolean {
  if (v.estimatedCostMin === undefined || v.estimatedCostMax === undefined) return true;
  return v.estimatedCostMax >= v.estimatedCostMin;
}
const costRangeMessage = { message: "ค่าใช้จ่ายสูงสุดต้องไม่น้อยกว่าค่าใช้จ่ายต่ำสุด", path: ["estimatedCostMax"] };

export const placeProposeBodySchema = z
  .object({ ...placeFields, mediaId: uuidSchema.optional() })
  .refine(costRangeOk, costRangeMessage);
export type PlaceProposeBody = z.infer<typeof placeProposeBodySchema>;

export const adminPlaceCreateBodySchema = z
  .object({
    ...placeFields,
    slug: slugSchema.optional(),
    coverImageUrl: z.url().optional().nullable(),
    mediaId: uuidSchema.optional(),
  })
  .refine(costRangeOk, costRangeMessage);
export type AdminPlaceCreateBody = z.infer<typeof adminPlaceCreateBodySchema>;

export const adminPlacePatchBodySchema = z
  .object({
    provinceId: placeFields.provinceId.optional(),
    districtName: placeFields.districtName.optional(),
    nameTh: placeFields.nameTh.optional(),
    nameEn: placeFields.nameEn,
    category: categorySchema.optional(),
    descriptionTh: placeFields.descriptionTh.optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
    latitude: latitudeSchema.optional(),
    longitude: longitudeSchema.optional(),
    estimatedCostMin: thbAmountSchema.optional(),
    estimatedCostMax: thbAmountSchema.optional(),
    openingHours: placeFields.openingHours,
    coverImageUrl: z.url().optional().nullable(),
    slug: slugSchema.optional(),
    mediaId: uuidSchema.optional(),
    status: z.enum(PLACE_STATUSES).optional(),
    /** Shown to nobody but admins: stored in the audit log with the moderation action. */
    moderationNote: z.string().trim().max(500).optional(),
  })
  .refine(costRangeOk, costRangeMessage)
  .refine((v) => (v.latitude === undefined) === (v.longitude === undefined), {
    message: "ต้องส่งละติจูดและลองจิจูดพร้อมกัน",
    path: ["longitude"],
  });
export type AdminPlacePatchBody = z.infer<typeof adminPlacePatchBodySchema>;

export const NEAR_ME_RADII_KM = [5, 10, 25, 50] as const;
export type NearMeRadiusKm = (typeof NEAR_ME_RADII_KM)[number];

export const placesQuerySchema = z
  .object({
    category: categorySchema.optional(),
    region: regionCodeSchema.optional(),
    provinceSlug: z.string().min(1).max(80).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce
      .number()
      .refine((v): v is NearMeRadiusKm => (NEAR_ME_RADII_KM as readonly number[]).includes(v), {
        message: "radiusKm must be one of 5, 10, 25, 50",
      })
      .optional(),
    sort: z.enum(["popular", "distance", "newest"]).optional(),
    ...pageQuery,
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), {
    message: "lat and lng must be supplied together",
    path: ["lng"],
  });
export type PlacesQuery = z.infer<typeof placesQuerySchema>;

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, "พิมพ์อย่างน้อย 1 ตัวอักษร").max(120),
  provinceSlug: z.string().min(1).max(80).optional(),
  category: categorySchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

// ---------------------------------------------------------------- trips
export const budgetBreakdownSchema = z.object({
  food: thbAmountSchema,
  stay: thbAmountSchema,
  transport: thbAmountSchema,
  activities: thbAmountSchema,
  other: thbAmountSchema,
});

export const tripCreateBodySchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    primaryProvinceId: z.number().int().min(1),
    daysCount: z.number().int().min(1).max(30),
    nightsCount: z.number().int().min(0).max(30),
  })
  .refine((v) => v.nightsCount <= v.daysCount, {
    message: "จำนวนคืนต้องไม่มากกว่าจำนวนวัน",
    path: ["nightsCount"],
  });
export type TripCreateBody = z.infer<typeof tripCreateBodySchema>;

export const tripPatchBodySchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  primaryProvinceId: z.number().int().min(1).optional(),
  provinceIds: z.array(z.number().int().min(1)).max(10).optional(),
  daysCount: z.number().int().min(1).max(30).optional(),
  nightsCount: z.number().int().min(0).max(30).optional(),
  accommodationName: z.string().trim().max(200).nullable().optional(),
  accommodationCost: thbAmountSchema.nullable().optional(),
  totalBudget: thbAmountSchema.nullable().optional(),
  budgetBreakdown: budgetBreakdownSchema.nullable().optional(),
  summaryReview: z.string().trim().max(8000).nullable().optional(),
  coverMediaId: uuidSchema.nullable().optional(),
});
export type TripPatchBody = z.infer<typeof tripPatchBodySchema>;

export const tripItemInputSchema = z.object({
  placeId: uuidSchema,
  dayNumber: z.number().int().min(1).max(30),
  sortOrder: z.number().int().min(0).max(500),
  visitNote: z.string().trim().max(1000).nullable().optional(),
  spentAmount: thbAmountSchema.nullable().optional(),
});
export type TripItemInput = z.infer<typeof tripItemInputSchema>;

export const tripItemsBodySchema = z.object({
  items: z.array(tripItemInputSchema).max(200),
});

export const MIN_REVIEW_LENGTH = 30;

export const tripPublishBodySchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    daysCount: z.number().int().min(1).max(30),
    nightsCount: z.number().int().min(0).max(30),
    accommodationName: z.string().trim().max(200).nullable().optional(),
    accommodationCost: thbAmountSchema.nullable().optional(),
    totalBudget: z.number().int().min(1, "กรุณาระบุงบประมาณรวม").max(10_000_000),
    budgetBreakdown: budgetBreakdownSchema,
    summaryReview: z
      .string()
      .trim()
      .min(MIN_REVIEW_LENGTH, `รีวิวควรมีอย่างน้อย ${MIN_REVIEW_LENGTH} ตัวอักษร`)
      .max(8000),
    mediaIds: z.array(uuidSchema).max(20).default([]),
  })
  .refine((v) => v.nightsCount <= v.daysCount, {
    message: "จำนวนคืนต้องไม่มากกว่าจำนวนวัน",
    path: ["nightsCount"],
  })
  .refine((v) => v.nightsCount === 0 || (v.accommodationName?.length ?? 0) >= 2, {
    message: "ทริปค้างคืนต้องระบุชื่อที่พัก",
    path: ["accommodationName"],
  })
  .refine(
    (v) => {
      const b = v.budgetBreakdown;
      const sum = b.food + b.stay + b.transport + b.activities + b.other;
      return Math.abs(sum - v.totalBudget) <= 1;
    },
    { message: "ผลรวมรายการค่าใช้จ่ายต้องเท่ากับงบประมาณรวม", path: ["budgetBreakdown"] },
  );
export type TripPublishBody = z.infer<typeof tripPublishBodySchema>;

export const tripsQuerySchema = z.object({
  provinceSlug: z.string().min(1).max(80).optional(),
  region: regionCodeSchema.optional(),
  daysCount: z.coerce.number().int().min(1).max(30).optional(),
  maxBudget: z.coerce.number().int().min(1).optional(),
  sort: z.enum(["trending", "newest", "budget_asc"]).default("trending"),
  ...pageQuery,
});
export type TripsQuery = z.infer<typeof tripsQuerySchema>;

export const myTripsQuerySchema = z.object({
  visibility: z.enum(TRIP_VISIBILITIES).optional(),
});

export const fromAiPlanBodySchema = z.object({
  jobId: z.string().min(1).max(80),
  title: z.string().trim().min(3).max(160).optional(),
});

// ---------------------------------------------------------------- AI planner
export const BUDGET_TIERS = ["budget", "standard", "comfort"] as const;
export type BudgetTier = (typeof BUDGET_TIERS)[number];
export const BUDGET_TIER_LABELS_TH: Record<BudgetTier, string> = {
  budget: "ประหยัด",
  standard: "มาตรฐาน",
  comfort: "สบาย ๆ",
};

export const aiPlanRequestSchema = z
  .object({
    provinceSlug: z.string().min(1).max(80),
    daysCount: z.number().int().min(1).max(10),
    nightsCount: z.number().int().min(0).max(10),
    styles: z.array(categorySchema).min(1).max(7),
    groupSize: z.number().int().min(1).max(20).default(2),
    budgetTier: z.enum(BUDGET_TIERS).default("standard"),
  })
  .refine((v) => v.nightsCount <= v.daysCount, {
    message: "จำนวนคืนต้องไม่มากกว่าจำนวนวัน",
    path: ["nightsCount"],
  });
export type AIPlanRequest = z.infer<typeof aiPlanRequestSchema>;

// ---------------------------------------------------------------- admin
export const adminPlacesQuerySchema = z.object({
  status: z.enum(PLACE_STATUSES).optional(),
  provinceSlug: z.string().min(1).max(80).optional(),
  category: categorySchema.optional(),
  q: z.string().trim().max(120).optional(),
  ...pageQuery,
});

export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  role: z.enum(ROLES).optional(),
  banned: z.enum(["true", "false"]).optional(),
  ...pageQuery,
});

export const adminTripsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  provinceSlug: z.string().min(1).max(80).optional(),
  visibility: z.enum(TRIP_VISIBILITIES).optional(),
  ...pageQuery,
});

export const adminDeleteTripBodySchema = z.object({
  reason: z.string().trim().min(3, "กรุณาระบุเหตุผล").max(500),
});

export const adminUnpublishTripBodySchema = z.object({
  reason: z.string().trim().min(3, "กรุณาระบุเหตุผล").max(500),
});

export const banBodySchema = z
  .object({
    banned: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((v) => !v.banned || (v.reason?.length ?? 0) >= 3, {
    message: "กรุณาระบุเหตุผลการระงับบัญชี",
    path: ["reason"],
  });
export type BanBody = z.infer<typeof banBodySchema>;

export const roleBodySchema = z.object({ role: z.enum(ROLES) });
