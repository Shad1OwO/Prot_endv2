import { pgEnum } from "drizzle-orm/pg-core";
import {
  MEDIA_ENTITY_TYPES,
  PLACE_CATEGORIES,
  PLACE_STATUSES,
  REGION_CODES,
  ROLES,
  SCAN_STATUSES,
  TRIP_VISIBILITIES,
} from "@tourism/shared";

export const userRoleEnum = pgEnum("user_role", ROLES);
export const regionCodeEnum = pgEnum("region_code", REGION_CODES);
export const placeCategoryEnum = pgEnum("place_category", PLACE_CATEGORIES);
export const placeStatusEnum = pgEnum("place_status", PLACE_STATUSES);
export const tripVisibilityEnum = pgEnum("trip_visibility", TRIP_VISIBILITIES);
export const mediaEntityTypeEnum = pgEnum("media_entity_type", MEDIA_ENTITY_TYPES);
export const scanStatusEnum = pgEnum("scan_status", SCAN_STATUSES);
