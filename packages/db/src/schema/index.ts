import { relations } from "drizzle-orm";
import { provinces, regions } from "./geography";
import { mediaAssets } from "./media";
import { placeLikes, places } from "./places";
import { tripItems, tripLikes, tripProvinces, trips } from "./trips";
import { sessions, users } from "./users";

export * from "./enums";
export * from "./users";
export * from "./geography";
export * from "./places";
export * from "./trips";
export * from "./media";

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  trips: many(trips),
  submittedPlaces: many(places),
  media: many(mediaAssets),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const regionsRelations = relations(regions, ({ many }) => ({ provinces: many(provinces) }));

export const provincesRelations = relations(provinces, ({ one, many }) => ({
  region: one(regions, { fields: [provinces.regionId], references: [regions.id] }),
  places: many(places),
}));

export const placesRelations = relations(places, ({ one, many }) => ({
  province: one(provinces, { fields: [places.provinceId], references: [provinces.id] }),
  submittedBy: one(users, { fields: [places.submittedByUserId], references: [users.id] }),
  likes: many(placeLikes),
  tripItems: many(tripItems),
}));

export const placeLikesRelations = relations(placeLikes, ({ one }) => ({
  user: one(users, { fields: [placeLikes.userId], references: [users.id] }),
  place: one(places, { fields: [placeLikes.placeId], references: [places.id] }),
}));

export const tripsRelations = relations(trips, ({ one, many }) => ({
  author: one(users, { fields: [trips.userId], references: [users.id] }),
  primaryProvince: one(provinces, { fields: [trips.primaryProvinceId], references: [provinces.id] }),
  clonedFrom: one(trips, { fields: [trips.clonedFromTripId], references: [trips.id], relationName: "clones" }),
  items: many(tripItems),
  provinces: many(tripProvinces),
  likes: many(tripLikes),
}));

export const tripItemsRelations = relations(tripItems, ({ one }) => ({
  trip: one(trips, { fields: [tripItems.tripId], references: [trips.id] }),
  place: one(places, { fields: [tripItems.placeId], references: [places.id] }),
}));

export const tripProvincesRelations = relations(tripProvinces, ({ one }) => ({
  trip: one(trips, { fields: [tripProvinces.tripId], references: [trips.id] }),
  province: one(provinces, { fields: [tripProvinces.provinceId], references: [provinces.id] }),
}));

export const tripLikesRelations = relations(tripLikes, ({ one }) => ({
  user: one(users, { fields: [tripLikes.userId], references: [users.id] }),
  trip: one(trips, { fields: [tripLikes.tripId], references: [trips.id] }),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ one }) => ({
  uploader: one(users, { fields: [mediaAssets.uploaderUserId], references: [users.id] }),
}));
