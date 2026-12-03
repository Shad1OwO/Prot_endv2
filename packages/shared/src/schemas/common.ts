import { z } from "zod";
import { PLACE_CATEGORIES } from "../constants/categories";
import { REGION_CODES } from "../constants/regions";

export const categorySchema = z.enum(PLACE_CATEGORIES);
export const regionCodeSchema = z.enum(REGION_CODES);
export const uuidSchema = z.uuid();
export const slugSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case");

/** Rough bounding box of Thailand's territory (incl. islands). Used to reject foreign coordinates. */
export const THAILAND_BOUNDS = { minLat: 5.5, maxLat: 20.6, minLng: 97.2, maxLng: 105.75 } as const;

export function isInsideThailandBounds(lat: number, lng: number): boolean {
  return (
    lat >= THAILAND_BOUNDS.minLat &&
    lat <= THAILAND_BOUNDS.maxLat &&
    lng >= THAILAND_BOUNDS.minLng &&
    lng <= THAILAND_BOUNDS.maxLng
  );
}

export const latitudeSchema = z
  .number()
  .min(THAILAND_BOUNDS.minLat, "ละติจูดต้องอยู่ในประเทศไทย")
  .max(THAILAND_BOUNDS.maxLat, "ละติจูดต้องอยู่ในประเทศไทย");
export const longitudeSchema = z
  .number()
  .min(THAILAND_BOUNDS.minLng, "ลองจิจูดต้องอยู่ในประเทศไทย")
  .max(THAILAND_BOUNDS.maxLng, "ลองจิจูดต้องอยู่ในประเทศไทย");

export const thbAmountSchema = z.number().int().min(0).max(10_000_000);

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
};

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface ApiErrorBody {
  error: string;
  message: string;
  details?: unknown;
}

export const ROLES = ["member", "admin"] as const;
export type UserRole = (typeof ROLES)[number];
/** `guest` is the absence of a session — it is never stored. */
export type ViewerRole = UserRole | "guest";
