-- Extensions required by the spatial (PostGIS) and fuzzy-search (pg_trgm) features.
CREATE EXTENSION IF NOT EXISTS postgis;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pgcrypto;--> statement-breakpoint
CREATE TYPE "public"."media_entity_type" AS ENUM('place', 'trip');--> statement-breakpoint
CREATE TYPE "public"."place_category" AS ENUM('nature', 'beach', 'city', 'culture', 'restaurant', 'cafe', 'accommodation');--> statement-breakpoint
CREATE TYPE "public"."place_status" AS ENUM('approved', 'pending', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."region_code" AS ENUM('north', 'northeast', 'central', 'east', 'west', 'south');--> statement-breakpoint
CREATE TYPE "public"."scan_status" AS ENUM('pending_upload', 'scanning', 'clean', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."trip_visibility" AS ENUM('private', 'public');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('member', 'admin');--> statement-breakpoint
CREATE TABLE "admin_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" uuid,
	"action" varchar(64) NOT NULL,
	"target_type" varchar(32) NOT NULL,
	"target_id" varchar(64) NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"user_agent" text,
	"ip_address" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"google_id" varchar(128) NOT NULL,
	"email" varchar(320) NOT NULL,
	"name" varchar(200) NOT NULL,
	"avatar_url" text,
	"role" "user_role" DEFAULT 'member' NOT NULL,
	"is_banned" boolean DEFAULT false NOT NULL,
	"ban_reason" text,
	"banned_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_google_id_unique" UNIQUE("google_id"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "provinces" (
	"id" serial PRIMARY KEY NOT NULL,
	"region_id" integer NOT NULL,
	"iso_code" varchar(8) NOT NULL,
	"name_th" varchar(120) NOT NULL,
	"name_en" varchar(120) NOT NULL,
	"slug" varchar(80) NOT NULL,
	"svg_path_id" varchar(16) NOT NULL,
	"center_lat" double precision NOT NULL,
	"center_lng" double precision NOT NULL,
	"hero_image_url" text,
	"overview_th" text DEFAULT '' NOT NULL,
	"best_season_th" text DEFAULT '' NOT NULL,
	CONSTRAINT "provinces_iso_code_unique" UNIQUE("iso_code"),
	CONSTRAINT "provinces_slug_unique" UNIQUE("slug"),
	CONSTRAINT "provinces_svg_path_id_unique" UNIQUE("svg_path_id")
);
--> statement-breakpoint
CREATE TABLE "regions" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" "region_code" NOT NULL,
	"name_th" varchar(120) NOT NULL,
	"name_en" varchar(120) NOT NULL,
	"color_hex" varchar(7) NOT NULL,
	"display_order" smallint NOT NULL,
	CONSTRAINT "regions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "place_likes" (
	"user_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "place_likes_user_id_place_id_pk" PRIMARY KEY("user_id","place_id")
);
--> statement-breakpoint
CREATE TABLE "places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"province_id" integer NOT NULL,
	"district_name" varchar(120) NOT NULL,
	"name_th" varchar(200) NOT NULL,
	"name_en" varchar(200),
	"slug" varchar(200) NOT NULL,
	"category" "place_category" NOT NULL,
	"description_th" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"location" geography(Point, 4326) GENERATED ALWAYS AS ((ST_SetSRID(ST_MakePoint(longitude, latitude), 4326))::geography) STORED NOT NULL,
	"estimated_cost_min" integer DEFAULT 0 NOT NULL,
	"estimated_cost_max" integer DEFAULT 0 NOT NULL,
	"opening_hours" varchar(200),
	"cover_image_url" text,
	"status" "place_status" DEFAULT 'approved' NOT NULL,
	"submitted_by_user_id" uuid,
	"likes_count" integer DEFAULT 0 NOT NULL,
	"trip_inclusions_count" integer DEFAULT 0 NOT NULL,
	"views_count" integer DEFAULT 0 NOT NULL,
	"popularity_score" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "places_slug_unique" UNIQUE("slug"),
	CONSTRAINT "places_cost_range_chk" CHECK ("places"."estimated_cost_max" >= "places"."estimated_cost_min" AND "places"."estimated_cost_min" >= 0),
	CONSTRAINT "places_lat_chk" CHECK ("places"."latitude" BETWEEN 5.5 AND 20.6),
	CONSTRAINT "places_lng_chk" CHECK ("places"."longitude" BETWEEN 97.2 AND 105.75)
);
--> statement-breakpoint
CREATE TABLE "trip_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"day_number" integer NOT NULL,
	"sort_order" integer NOT NULL,
	"visit_note" text,
	"spent_amount" integer,
	CONSTRAINT "trip_items_day_chk" CHECK ("trip_items"."day_number" >= 1 AND "trip_items"."sort_order" >= 0),
	CONSTRAINT "trip_items_spent_chk" CHECK (coalesce("trip_items"."spent_amount", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "trip_likes" (
	"user_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_likes_user_id_trip_id_pk" PRIMARY KEY("user_id","trip_id")
);
--> statement-breakpoint
CREATE TABLE "trip_provinces" (
	"trip_id" uuid NOT NULL,
	"province_id" integer NOT NULL,
	CONSTRAINT "trip_provinces_trip_id_province_id_pk" PRIMARY KEY("trip_id","province_id")
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"primary_province_id" integer NOT NULL,
	"title" varchar(160) NOT NULL,
	"slug" varchar(200) NOT NULL,
	"visibility" "trip_visibility" DEFAULT 'private' NOT NULL,
	"days_count" integer DEFAULT 1 NOT NULL,
	"nights_count" integer DEFAULT 0 NOT NULL,
	"accommodation_name" varchar(200),
	"accommodation_cost" integer,
	"total_budget" integer,
	"budget_breakdown" jsonb,
	"summary_review" text,
	"cover_image_url" text,
	"cloned_from_trip_id" uuid,
	"likes_count" integer DEFAULT 0 NOT NULL,
	"clones_count" integer DEFAULT 0 NOT NULL,
	"views_count" integer DEFAULT 0 NOT NULL,
	"trending_score" double precision DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trips_slug_unique" UNIQUE("slug"),
	CONSTRAINT "trips_days_chk" CHECK ("trips"."days_count" >= 1 AND "trips"."nights_count" >= 0 AND "trips"."nights_count" <= "trips"."days_count"),
	CONSTRAINT "trips_money_chk" CHECK (coalesce("trips"."total_budget", 0) >= 0 AND coalesce("trips"."accommodation_cost", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploader_user_id" uuid NOT NULL,
	"entity_type" "media_entity_type" NOT NULL,
	"entity_id" uuid,
	"quarantine_key" text,
	"public_key" text,
	"public_url" text,
	"mime_type" varchar(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"original_file_name" varchar(200),
	"scan_status" "scan_status" DEFAULT 'pending_upload' NOT NULL,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provinces" ADD CONSTRAINT "provinces_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "place_likes" ADD CONSTRAINT "place_likes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "place_likes" ADD CONSTRAINT "place_likes_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_likes" ADD CONSTRAINT "trip_likes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_likes" ADD CONSTRAINT "trip_likes_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_provinces" ADD CONSTRAINT "trip_provinces_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_provinces" ADD CONSTRAINT "trip_provinces_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_primary_province_id_provinces_id_fk" FOREIGN KEY ("primary_province_id") REFERENCES "public"."provinces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_cloned_from_trip_id_trips_id_fk" FOREIGN KEY ("cloned_from_trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploader_user_id_users_id_fk" FOREIGN KEY ("uploader_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_target_idx" ON "admin_audit_log" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");--> statement-breakpoint
CREATE INDEX "users_banned_idx" ON "users" USING btree ("is_banned") WHERE "users"."is_banned";--> statement-breakpoint
CREATE INDEX "provinces_region_idx" ON "provinces" USING btree ("region_id");--> statement-breakpoint
CREATE INDEX "place_likes_place_idx" ON "place_likes" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "places_province_idx" ON "places" USING btree ("province_id");--> statement-breakpoint
CREATE INDEX "places_category_idx" ON "places" USING btree ("category");--> statement-breakpoint
CREATE INDEX "places_status_idx" ON "places" USING btree ("status");--> statement-breakpoint
CREATE INDEX "places_popularity_idx" ON "places" USING btree ("popularity_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "places_location_gist_idx" ON "places" USING gist ("location");--> statement-breakpoint
CREATE INDEX "places_tags_gin_idx" ON "places" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "places_name_trgm_idx" ON "places" USING gin ("name_th" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "places_name_en_trgm_idx" ON "places" USING gin (lower(coalesce("name_en", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "trip_items_trip_idx" ON "trip_items" USING btree ("trip_id","day_number","sort_order");--> statement-breakpoint
CREATE INDEX "trip_items_place_idx" ON "trip_items" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "trip_likes_trip_idx" ON "trip_likes" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "trip_provinces_province_idx" ON "trip_provinces" USING btree ("province_id");--> statement-breakpoint
CREATE INDEX "trips_user_idx" ON "trips" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trips_primary_province_idx" ON "trips" USING btree ("primary_province_id");--> statement-breakpoint
CREATE INDEX "trips_visibility_idx" ON "trips" USING btree ("visibility");--> statement-breakpoint
CREATE INDEX "trips_trending_idx" ON "trips" USING btree ("trending_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "media_entity_idx" ON "media_assets" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "media_uploader_idx" ON "media_assets" USING btree ("uploader_user_id");--> statement-breakpoint
CREATE INDEX "media_scan_status_idx" ON "media_assets" USING btree ("scan_status");