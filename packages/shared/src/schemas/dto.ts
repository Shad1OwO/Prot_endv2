/**
 * Response DTOs shared by apps/api (producer) and apps/web (consumer).
 * Dates are ISO-8601 strings on the wire.
 */
import type { PlaceCategory } from "../constants/categories";
import type { RegionCode } from "../constants/regions";
import type { UserRole } from "./common";

export const PLACE_STATUSES = ["approved", "pending", "rejected"] as const;
export type PlaceStatus = (typeof PLACE_STATUSES)[number];

export const TRIP_VISIBILITIES = ["private", "public"] as const;
export type TripVisibility = (typeof TRIP_VISIBILITIES)[number];

export const SCAN_STATUSES = ["pending_upload", "scanning", "clean", "rejected"] as const;
export type ScanStatus = (typeof SCAN_STATUSES)[number];

export const MEDIA_ENTITY_TYPES = ["place", "trip"] as const;
export type MediaEntityType = (typeof MEDIA_ENTITY_TYPES)[number];

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: UserRole;
  isBanned: boolean;
  createdAt: string;
}

export interface AuthorDTO {
  id: string;
  name: string;
  avatarUrl: string | null;
}

// ---------------------------------------------------------------- geography
export interface ProvinceSummaryDTO {
  id: number;
  isoCode: string;
  slug: string;
  nameTh: string;
  nameEn: string;
  regionCode: RegionCode;
  centerLat: number;
  centerLng: number;
  svgPathId: string;
  placeCount: number;
}

export interface RegionNodeDTO {
  code: RegionCode;
  nameTh: string;
  nameEn: string;
  colorHex: string;
  displayOrder: number;
  placeCount: number;
  provinces: ProvinceSummaryDTO[];
}

export interface GeographyTreeDTO {
  regions: RegionNodeDTO[];
  totalPlaces: number;
  totalProvinces: number;
}

// ---------------------------------------------------------------- places
export interface PlaceCardDTO {
  id: string;
  slug: string;
  nameTh: string;
  nameEn: string | null;
  category: PlaceCategory;
  districtName: string;
  provinceId: number;
  provinceSlug: string;
  provinceNameTh: string;
  regionCode: RegionCode;
  latitude: number;
  longitude: number;
  coverImageUrl: string | null;
  estimatedCostMin: number;
  estimatedCostMax: number;
  tags: string[];
  likesCount: number;
  tripInclusionsCount: number;
  popularityScore: number;
  /** Present when the request supplied lat/lng. */
  distanceKm: number | null;
}

export interface MediaDTO {
  id: string;
  publicUrl: string | null;
  mimeType: string;
  scanStatus: ScanStatus;
  createdAt: string;
}

export interface PlaceDetailDTO extends PlaceCardDTO {
  descriptionTh: string;
  openingHours: string | null;
  viewsCount: number;
  status: PlaceStatus;
  gallery: MediaDTO[];
  likedByMe: boolean;
  relatedTrips: TripLogCardDTO[];
  nearby: PlaceCardDTO[];
  createdAt: string;
}

// ---------------------------------------------------------------- trips
export interface BudgetBreakdown {
  food: number;
  stay: number;
  transport: number;
  activities: number;
  other: number;
}

export const BUDGET_KEYS = ["stay", "food", "transport", "activities", "other"] as const satisfies readonly (keyof BudgetBreakdown)[];

export const BUDGET_LABELS_TH: Record<keyof BudgetBreakdown, string> = {
  stay: "ที่พัก",
  food: "อาหาร & เครื่องดื่ม",
  transport: "การเดินทาง",
  activities: "ค่าเข้า & กิจกรรม",
  other: "อื่น ๆ",
};

export interface TripLogCardDTO {
  id: string;
  slug: string;
  title: string;
  visibility: TripVisibility;
  coverImageUrl: string | null;
  primaryProvince: { id: number; slug: string; nameTh: string; regionCode: RegionCode };
  daysCount: number;
  nightsCount: number;
  totalBudget: number | null;
  accommodationName: string | null;
  likesCount: number;
  clonesCount: number;
  viewsCount: number;
  trendingScore: number;
  stopsCount: number;
  publishedAt: string | null;
  updatedAt: string;
  author: AuthorDTO;
}

export interface TripItemDTO {
  id: string;
  placeId: string;
  dayNumber: number;
  sortOrder: number;
  visitNote: string | null;
  spentAmount: number | null;
  place: PlaceCardDTO;
}

export interface TripDetailDTO extends TripLogCardDTO {
  accommodationCost: number | null;
  budgetBreakdown: BudgetBreakdown | null;
  summaryReview: string | null;
  clonedFrom: { id: string; slug: string; title: string } | null;
  provinces: { id: number; slug: string; nameTh: string }[];
  items: TripItemDTO[];
  gallery: MediaDTO[];
  likedByMe: boolean;
  isOwner: boolean;
  createdAt: string;
}

// ---------------------------------------------------------------- hub / home / search
export interface ProvinceHubDTO {
  province: ProvinceSummaryDTO & {
    overviewTh: string;
    bestSeasonTh: string;
    heroImageUrl: string | null;
    regionNameTh: string;
    regionColorHex: string;
  };
  placesByCategory: Record<PlaceCategory, PlaceCardDTO[]>;
  topTrips: TripLogCardDTO[];
  stats: {
    placeCount: number;
    publicTripCount: number;
    /** Average community spend per day (THB) from public trips in this province. */
    avgDailyBudget: number | null;
  };
  neighbours: { slug: string; nameTh: string }[];
}

export interface HomeHighlightsDTO {
  popularPlaces: PlaceCardDTO[];
  trendingTrips: TripLogCardDTO[];
  totals: { places: number; publicTrips: number; provincesCovered: number };
}

export interface SearchResultDTO {
  query: string;
  interpreted: {
    categories: PlaceCategory[];
    provinces: { slug: string; nameTh: string }[];
    freeText: string;
  };
  places: (PlaceCardDTO & { relevance: number })[];
  trips: TripLogCardDTO[];
}

// ---------------------------------------------------------------- uploads
export interface PresignResultDTO {
  mediaId: string;
  uploadUrl: string;
  objectKey: string;
  expiresIn: number;
  requiredHeaders: Record<string, string>;
}

export interface UploadStatusDTO {
  mediaId: string;
  scanStatus: ScanStatus;
  publicUrl: string | null;
  rejectionReason: string | null;
}

// ---------------------------------------------------------------- admin
export interface AdminPlaceRowDTO extends PlaceCardDTO {
  status: PlaceStatus;
  descriptionTh: string;
  openingHours: string | null;
  viewsCount: number;
  submittedBy: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserRowDTO {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: UserRole;
  isBanned: boolean;
  banReason: string | null;
  bannedAt: string | null;
  createdAt: string;
  tripsCount: number;
  placesSubmitted: number;
}

export interface AdminTripRowDTO extends TripLogCardDTO {
  media: MediaDTO[];
  authorEmail: string;
}

export interface AdminStatsDTO {
  placesByCategory: Record<PlaceCategory, number>;
  totalApprovedPlaces: number;
  pendingPlaces: number;
  rejectedPlaces: number;
  publicTrips: number;
  privateTrips: number;
  totalUsers: number;
  adminUsers: number;
  bannedUsers: number;
  media: {
    scanning: number;
    clean: number;
    rejected: number;
    queueWaiting: number;
    queueActive: number;
    queueFailed: number;
  };
  recentPending: AdminPlaceRowDTO[];
}
