# Role & Mission
You are a Principal Full-Stack Staff Engineer. Your task is to architect and implement the entire **"Thailand Community Tourism & Smart Trip Platform" (`tourism-platform`)** monorepo from the ground up with zero placeholders, zero mock stubs, and strict end-to-end type safety.

You must follow the **10-Phase Execution Plan** at the end of this specification sequentially. Complete every file in a phase and pass its **Verification Gate** before advancing to the next phase.

---

# 1. Core Product Vision & Non-Negotiable Advisor Requirements
1. **Strict Thailand-Only Scope (6 Regions, 77 Provinces):**
   - Completely eliminate any "Worldwide / Global" catalog toggle or non-Thai locations.
   - Structure all discovery around Thailand's **6 Regions** (Northern, Northeastern/Isan, Central, Eastern, Western, Southern) and **77 Provinces** down to District (`amphoe`) level.
2. **Clear Differentiation Over Generic AI Chatbots:**
   - Center the product on **Authentic User-Generated Travel Logs** where real travelers share verified trip itineraries, actual total budgets spent (THB), real accommodation names/costs, and real trip photos—allowing other users to view and **one-click clone** real plans into their own planner.
3. **Zero Unverified API Garbage:**
   - Do NOT ingest noisy raw Wikidata/Wikimedia dumps where categories or images mismatch (e.g., beaches appearing inside restaurant filters).
   - Provide a deterministic, category-verified Thailand Seed Dataset + Member Crowdsourced Place Submission (`pending` -> Admin `approved`) + Admin CRUD.
4. **Intuitive, Mobile-First Discovery Flows:**
   - **Interactive SVG Thailand Map:** 6 color-coded regions with smooth zoom/hover animations -> drill down to provinces -> open **Province Hub Page**.
   - **Dead-End-Free Category Filtering:** Selecting any category (`nature`, `beach`, `city`, `culture`, `restaurant`, `cafe`, `accommodation`) immediately displays a sticky Location Scope Bar with two explicit options: **"ใกล้ฉัน" (Near Me via GPS + PostGIS radius)** or **"เลือกจังหวัด" (Province selector grouped by region)**.
5. **Simple AI Search & DB-Grounded Budget Planner:**
   - Single-word or natural Thai/English search (e.g., `"ชายหาด"`, `"คาเฟ่เชียงใหม่"`) works immediately—NO minimum 10-keyword rule and NO confusing legacy placeholder text.
   - AI Trip & Budget Planner takes user-selected province(s), day/night count, and travel style, then builds a day-by-day plan and THB budget estimate grounded **strictly** on approved DB places and real community trip expense averages.
6. **Strict 3-Tier RBAC (`guest`, `member`, `admin`) & Full Admin Back-Office:**
   - Enforce permissions at both UI and API middleware layers, including instant Redis-backed user ban enforcement and R2 media cleanup on moderation.

---

# 2. Target Monorepo Directory Structure

Create and maintain this exact workspace layout using **Bun Workspaces** and **TypeScript (`strict: true`)**:

```text
tourism-platform/
├── package.json                     # Bun workspaces: ["apps/*", "packages/*"] + root scripts
├── tsconfig.base.json               # Strict shared TS configuration
├── compose.yml                      # Production Docker Compose (Cloudflare R2, NO MinIO)
├── .env.example                     # Documented env vars for local & production
├── deploy.md                        # Rebuild & zero-stale-cache deployment runbook
├── ops/
│   ├── prometheus.yml               # Scrape configs for api, worker, otel-collector
│   ├── alerts.yml                   # Error rate, queue lag, ClamAV/DB health rules
│   └── otel-collector.yaml          # OTLP receiver -> Prometheus exporter pipeline
├── secrets/                         # .gitkeep + instructions for postgres_password.txt, grafana_password.txt
├── packages/
│   ├── shared/
│   │   ├── package.json
│   │   └── src/
│   │       ├── constants/
│   │       │   ├── regions.ts       # Canonical 6 Thai regions metadata
│   │       │   ├── provinces.ts     # All 77 Thai provinces (TH-code, Thai/EN names, slug, regionCode, lat/lng, svgPathId)
│   │       │   └── categories.ts    # Place categories, Thai labels, icons
│   │       ├── schemas/             # Shared TypeBox/Zod DTOs for Places, Trips, Auth, AI, Admin
│   │       ├── env.ts               # Secret-file-or-env loader (/run/secrets/* fallback to process.env)
│   │       └── index.ts
│   └── db/
│       ├── package.json
│       ├── drizzle.config.ts
│       ├── migrations/              # SQL migrations including PostGIS + pg_trgm extensions & GIST/GIN indexes
│       └── src/
│           ├── client.ts            # postgres.js + Drizzle instance
│           ├── schema/
│           │   ├── users.ts         # users, sessions (metadata)
│           │   ├── geography.ts     # regions, provinces
│           │   ├── places.ts        # places (PostGIS geography point), place_likes
│           │   ├── trips.ts         # trips, trip_provinces, trip_items, trip_likes
│           │   └── media.ts         # media_assets (quarantine/clean state tracking)
│           ├── queries/
│           │   ├── spatial.ts       # Typed PostGIS ST_DWithin, ST_Distance, ST_MakePoint helpers
│           │   └── trending.ts      # Popularity & trending aggregation SQL queries
│           ├── seed/
│           │   ├── index.ts         # Idempotent master seed runner
│           │   ├── provinces-data.ts# Full 77 provinces dataset
│           │   ├── places-data.ts   # Rich verified Thai places across 12+ flagship provinces & baseline 77 coverage
│           │   └── sample-trips.ts  # Realistic public travel logs (e.g., Phu Kradueng 3D2N, Chiang Mai Cafe/Nature, Krabi Beach)
│           └── index.ts
├── apps/
│   ├── api/
│   │   ├── Dockerfile               # Multi-stage Bun production image (port 4520)
│   │   ├── package.json
│   │   └── src/
│   │       ├── index.ts             # Elysia server entry, OTel init, graceful shutdown, exports `type App` for Eden Treaty
│   │       ├── plugins/
│   │       │   ├── telemetry.ts     # OpenTelemetry + /metrics endpoint
│   │       │   ├── rate-limit.ts    # Redis sliding-window rate limiter reading `cf-connecting-ip`
│   │       │   ├── auth.ts          # Google OAuth 2.0 + Redis session validation + `is_banned` instant block
│   │       │   └── rbac.ts          # `requireMember` and `requireAdmin` Elysia macros/guards
│   │       ├── services/
│   │       │   ├── redis.ts         # Redis client, cache-aside wrapper, pattern invalidation, pub/sub
│   │       │   ├── r2.ts            # Cloudflare R2 S3 client: presigned PUT to `quarantine/*` & object deletion
│   │       │   └── queues.ts        # BullMQ producers (`media-scan`, `ai-planner`, `trending-sync`)
│   │       └── routes/
│   │           ├── health.ts        # GET /healthz (checks Postgres & Redis)
│   │           ├── auth.ts          # GET /auth/google, GET /auth/google/callback, POST /auth/logout, GET /auth/me
│   │           ├── geography.ts     # GET /regions, GET /provinces, GET /provinces/:slug/hub
│   │           ├── places.ts        # GET /places (category + province OR lat/lng/radiusKm), GET /places/:slug, POST /places/propose, POST /places/:id/like
│   │           ├── search.ts        # GET /search (instant Thai/EN hybrid keyword + tag + trigram search)
│   │           ├── trips.ts         # CRUD /trips (private planner + publish review + clone trip + like trip)
│   │           ├── ai-planner.ts    # POST /ai/plan-trip (enqueues worker job) + GET /ai/plan-trip/:jobId (poll/SSE result)
│   │           ├── uploads.ts       # POST /uploads/presign, POST /uploads/:mediaId/complete (triggers ClamAV scan)
│   │           └── admin.ts         # /admin/stats, /admin/places, /admin/places/:id/review, /admin/trips/:id, /admin/users/:id/ban, /admin/users/:id/role
│   ├── worker/
│   │   ├── Dockerfile               # Multi-stage Bun worker image
│   │   ├── package.json
│   │   └── src/
│   │       ├── index.ts             # BullMQ worker bootstrap, OTel init, scheduled repeatable jobs
│   │       ├── processors/
│   │       │   ├── media-scan.ts    # Streams R2 `quarantine/*` -> ClamAV TCP (`clamav:3310` INSTREAM) -> promotes to `public/*` or deletes
│   │       │   ├── ai-planner.ts    # Queries DB places & real trip budgets -> calls LLM over `egress` network (with deterministic rule-based fallback if no API key) -> validates place IDs -> stores plan in Redis
│   │       │   └── trending-sync.ts # Recomputes `popularity_score` & `trending_score` in Postgres + refreshes Redis top lists
│   │       └── lib/
│   │           ├── clamav.ts        # Zero-dependency Node/Bun net.Socket ClamAV `zINSTREAM\0` chunked protocol client
│   │           └── r2-worker.ts     # R2 GetObject stream, CopyObject, DeleteObject
│   └── web/
│       ├── Dockerfile               # Multi-stage Next.js standalone production build accepting NEXT_PUBLIC_* build args
│       ├── next.config.ts           # Standalone output, dynamic CSP (`connect-src`, `img-src` for R2 & API), remotePatterns
│       ├── package.json
│       └── src/
│           ├── app/
│           │   ├── layout.tsx       # Noto Sans Thai + Inter fonts, Mobile bottom nav + Desktop top nav, AuthProvider
│           │   ├── page.tsx         # Home: Interactive Thailand 6-Region SVG Map Hero + Instant AI Search + Popular Places + Trending Trips
│           │   ├── explore/page.tsx # Category Explorer with mandatory Sticky Location Bar ("ใกล้ฉัน" GPS radius vs "เลือกจังหวัด")
│           │   ├── provinces/[slug]/page.tsx # Province Hub: overview, top places, local restaurants, stays, province trip logs
│           │   ├── places/[slug]/page.tsx    # Place Detail: gallery, map pin, budget range, "Add to Trip", related public trips
│           │   ├── places/new/page.tsx       # Member Crowdsourced Place Proposal Form (interactive map pin picker + R2 upload)
│           │   ├── trips/page.tsx            # Public Community Travel Logs feed (filter by province, duration, max budget)
│           │   ├── trips/[slug]/page.tsx     # Public Trip Log Detail: day-by-day stops, real budget breakdown, hotel info, gallery, Like & "คัดลอกแผนทริปนี้"
│           │   ├── my-trips/page.tsx         # Authenticated Member's Private Draft Plans & Published Reviews
│           │   ├── my-trips/[id]/edit/page.tsx # Interactive Day-by-Day Trip Builder + "Publish as Public Review" modal/flow
│           │   ├── ai-planner/page.tsx       # Smart AI Itinerary & THB Budget Estimator + "Save to My Trips"
│           │   └── admin/
│           │       ├── layout.tsx            # Strict Admin role guard
│           │       ├── page.tsx              # Metrics overview + pending approvals queue
│           │       ├── places/page.tsx       # Full Places CRUD + Approve/Reject crowdsourced submissions
│           │       ├── trips/page.tsx        # Community Trip Logs & Photo Moderation
│           │       └── users/page.tsx        # User Role & Ban/Unban Management
│           ├── components/
│           │   ├── map/ThailandInteractiveMap.tsx # 6-region color-coded SVG map with Framer Motion region zoom & mobile region tabs
│           │   ├── filters/LocationScopeBar.tsx   # Geolocation API ("ใกล้ฉัน" 5/10/25/50km) + grouped 77-province picker
│           │   ├── trips/TripDayOrganizer.tsx     # Day tabs, stop reordering, per-stop cost/note inputs, Publish Review form
│           │   └── upload/R2ImageUploader.tsx     # Direct presigned PUT uploader with progress bar & ClamAV scan status badge
│           └── lib/
│               └── api.ts           # Eden Treaty client configured for SSR (`tourism-api:4520` / `NEXT_PUBLIC_API_ORIGIN`) & browser credentials
```

---

# 3. Infrastructure & Network Architecture Rules (`compose.yml`)

1. **Services & Networks:**
   - Remove `minio`, `minio_data`, and `minio_*` secrets completely. `worker.depends_on` waits ONLY on `postgres` (`service_healthy`) and `redis` (`service_healthy`).
   - Keep exact network isolation:
     - `edge`: `cloudflared`, `web` (alias `tourism-web`), `api` (alias `tourism-api`). (`api` uses `edge` to reach Google OAuth & R2 presigning metadata if needed).
     - `app` (`internal: true`): `web`, `api`, `worker`, `prometheus`, `grafana`, `otel-collector`.
     - `data` (`internal: true`): `api`, `worker`, `postgres` (`postgis/postgis:17-3.5-alpine`), `redis` (`redis:8.2-alpine`), `clamav` (`clamav/clamav:1.4`).
     - `egress`: `worker` and `clamav` ONLY. **Crucial:** Because `worker` owns `egress` outbound access for AI providers, all external LLM calls for AI Trip Planning MUST execute inside `apps/worker`, orchestrated via BullMQ + Redis!
2. **Docker Secrets Compatibility:**
   - Implement `readSecretOrEnv(secretFileEnvKey, directEnvKey)` in `packages/shared/src/env.ts` so `POSTGRES_PASSWORD_FILE=/run/secrets/postgres_password` works in Docker production while `DATABASE_URL` or `POSTGRES_PASSWORD` in `.env` works seamlessly during local `bun dev`.

---

# 4. Detailed Database Schema & Spatial Indexes (`packages/db`)

Enable PostgreSQL extensions in migration `0000`:
```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

Implement these exact tables and constraints:
1. **`users`:**
   - `id` (uuid PK), `google_id` (varchar unique), `email` (varchar unique), `name` (varchar), `avatar_url` (text), `role` (`'member' | 'admin'`, default `'member'`), `is_banned` (boolean default `false`), `ban_reason` (text nullable), `banned_at` (timestamptz nullable), `created_at`, `updated_at`.
   - Auto-promote any Google login whose email appears in comma-separated `ADMIN_EMAILS` env var to `role = 'admin'`.
2. **`regions` & `provinces`:**
   - `regions`: `id` (serial PK), `code` (`'north' | 'northeast' | 'central' | 'east' | 'west' | 'south'`), `name_th`, `name_en`, `color_hex`, `display_order`.
   - `provinces`: `id` (serial PK), `region_id` (FK), `iso_code` (e.g., `'TH-50'`), `name_th`, `name_en`, `slug` (unique), `svg_path_id` (unique), `center_lat` (double precision), `center_lng` (double precision), `hero_image_url`, `overview_th`, `best_season_th`.
3. **`places`:**
   - `id` (uuid PK), `province_id` (FK indexed), `district_name` (varchar), `name_th` (varchar), `name_en` (varchar nullable), `slug` (varchar unique), `category` (`'nature' | 'beach' | 'city' | 'culture' | 'restaurant' | 'cafe' | 'accommodation'`, indexed), `description_th` (text), `tags` (`text[]`), `latitude` (double precision), `longitude` (double precision), `location` (`geography(Point, 4326)` NOT NULL), `estimated_cost_min` (integer THB default 0), `estimated_cost_max` (integer THB default 0), `opening_hours` (varchar nullable), `cover_image_url` (text), `status` (`'approved' | 'pending' | 'rejected'`, default `'approved'`, indexed), `submitted_by_user_id` (uuid FK nullable), `likes_count` (int default 0), `trip_inclusions_count` (int default 0), `views_count` (int default 0), `popularity_score` (double precision default 0, indexed DESC), `created_at`, `updated_at`.
   - **Required Indexes:**
     - `CREATE INDEX places_location_gist_idx ON places USING GIST (location);`
     - `CREATE INDEX places_tags_gin_idx ON places USING GIN (tags);`
     - `CREATE INDEX places_name_trgm_idx ON places USING GIN (name_th gin_trgm_ops);`
4. **`trips`, `trip_provinces`, `trip_items`:**
   - `trips`: `id` (uuid PK), `user_id` (uuid FK indexed), `primary_province_id` (int FK indexed), `title` (varchar), `slug` (varchar unique), `visibility` (`'private' | 'public'`, default `'private'`, indexed), `days_count` (int default 1), `nights_count` (int default 0), `accommodation_name` (varchar nullable), `accommodation_cost` (int nullable THB), `total_budget` (int nullable THB), `budget_breakdown` (`jsonb` `{ food: number, stay: number, transport: number, activities: number, other: number }`), `summary_review` (text nullable), `cover_image_url` (text nullable), `cloned_from_trip_id` (uuid self-FK nullable), `likes_count` (int default 0), `clones_count` (int default 0), `views_count` (int default 0), `trending_score` (double precision default 0, indexed DESC), `published_at` (timestamptz nullable), `created_at`, `updated_at`.
   - `trip_items`: `id` (uuid PK), `trip_id` (uuid FK ON DELETE CASCADE), `place_id` (uuid FK ON DELETE RESTRICT), `day_number` (int >= 1), `sort_order` (int >= 0), `visit_note` (text nullable), `spent_amount` (int nullable THB).
5. **`media_assets`, `place_likes`, `trip_likes`:**
   - `media_assets`: `id` (uuid PK), `uploader_user_id` (uuid FK), `entity_type` (`'place' | 'trip'`), `entity_id` (uuid indexed), `quarantine_key` (text nullable), `public_key` (text nullable), `public_url` (text nullable), `mime_type` (varchar), `size_bytes` (int), `scan_status` (`'pending_upload' | 'scanning' | 'clean' | 'rejected'`), `rejection_reason` (text nullable), `created_at`.
   - `place_likes`: composite PK `(user_id, place_id)`.
   - `trip_likes`: composite PK `(user_id, trip_id)`.

---

# 5. API Specification, Caching & Worker Pipelines

## 5.1 Redis Caching & Ban Enforcement Rules (`apps/api`)
- **Session & Instant Ban:** Store sessions in `sess:{sessionId}` -> `{ userId, role }`. Maintain a Redis Set `banned:users`. Every authenticated request checks `SISMEMBER banned:users {userId}`; when an Admin bans a user, add `{userId}` to `banned:users` and update Postgres so active sessions are blocked in <1ms.
- **Cache Keys & Automatic Invalidation:**
  - `cache:geography:tree` (TTL 1h) -> 6 regions + 77 provinces + place counts.
  - `cache:province:hub:{slug}` (TTL 10m) -> province overview, top places by category, top public trips.
  - `cache:home:highlights` (TTL 5m) -> top 8 popular places + top 6 trending public trips.
  - Invalidate relevant keys immediately whenever a place is approved/edited/deleted or a public trip is published/edited/moderated.

## 5.2 Key Spatial & Search Queries
- **Near-Me Filter (`GET /places?category=restaurant&lat=13.7563&lng=100.5018&radiusKm=10`):**
  ```sql
  SELECT *,
    ROUND((ST_Distance(location, ST_SetSRID(ST_MakePoint(\$lng, \$lat), 4326)::geography) / 1000.0)::numeric, 2) AS distance_km
  FROM places
  WHERE status = 'approved'
    AND (\$category IS NULL OR category = \$category)
    AND ST_DWithin(location, ST_SetSRID(ST_MakePoint(\$lng, \$lat), 4326)::geography, $radiusKm * 1000)
  ORDER BY distance_km ASC
  LIMIT \$limit OFFSET \$offset;
  ```
- **Instant Hybrid Search (`GET /search?q=ชายหาด`):**
  - Match single words or phrases across `places.name_th`, `places.name_en`, `places.description_th`, `places.tags`, `provinces.name_th`, and category Thai synonyms (e.g., `"ทะเล"` / `"หาด"` / `"ชายหาด"` maps to `category = 'beach'` boost; `"ร้านข้าว"` / `"ของกิน"` maps to `category = 'restaurant'` boost) using `pg_trgm` `similarity()` + `ILIKE` + tag overlap, ranked by relevance + `popularity_score`.

## 5.3 ClamAV + Cloudflare R2 Media Pipeline (`apps/api` + `apps/worker`)
1. `POST /uploads/presign`: Validates Member auth, allowed MIME (`image/jpeg`, `image/png`, `image/webp`), max size `8 MB`. Creates `media_assets` row (`pending_upload`) and returns R2 presigned `PUT` URL for `quarantine/{mediaId}.{ext}` (expires in 300s).
2. `POST /uploads/:mediaId/complete`: Verifies ownership, sets `scan_status = 'scanning'`, enqueues `media-scan` job in BullMQ.
3. `worker/processors/media-scan.ts`:
   - Fetches object stream from R2 `quarantine/{mediaId}.{ext}` and verifies magic-byte file header (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`).
   - Streams chunks over TCP to `clamav:3310` using ClamAV's `zINSTREAM\0` protocol (`[4-byte big-endian length][chunk]...[0x00000000]`).
   - If response ends with `stream: OK`: copies object in R2 to `public/{entityType}/{mediaId}.{ext}` with `Cache-Control: public, max-age=31536000, immutable`, deletes quarantine key, updates `media_assets` to `scan_status = 'clean'` and sets `public_url = ${R2_PUBLIC_BASE_URL}/public/${entityType}/${mediaId}.${ext}` (and sets parent place/trip `cover_image_url` if empty).
   - If `FOUND` or corrupt: deletes quarantine key immediately, marks `scan_status = 'rejected'`.
   - Note: Include a `CLAMAV_BYPASS_DEV=false` env toggle documented ONLY for lightweight local laptop testing when ClamAV isn't running locally; keep it strictly `false` in `compose.yml`.

## 5.4 DB-Grounded AI Trip & Budget Planner (`apps/worker/src/processors/ai-planner.ts`)
1. `POST /ai/plan-trip` accepts `{ provinceSlug, daysCount, nightsCount, styles: Category[], groupSize, budgetTier: 'budget' | 'standard' | 'comfort' }` and returns `{ jobId }`.
2. `worker` pulls all `approved` places in that province (plus average `total_budget / days_count` and `accommodation_cost` from `public` community trips in that province).
3. If `AI_API_KEY` (OpenAI-compatible / Gemini endpoint) is configured, `worker` calls the LLM over the `egress` network with a strict JSON Schema constraining stop `placeId`s to ONLY the supplied DB UUIDs. If `AI_API_KEY` is not set, execute a smart deterministic heuristic planner (clustering places geographically per day with balanced categories + food stops + DB cost calculation) so the feature ALWAYS works 100% reliably in grading/demo environments!
4. Stores completed itinerary + itemized THB budget breakdown (`stay`, `food`, `activities`, `transport`, `totalEstimatedThb`, `basedOnCommunityTripsCount`) in Redis `ai:plan:{jobId}` (TTL 30m). User can click **"บันทึกเข้าทริปของฉัน"** (`POST /trips/from-ai-plan`) to convert it into a Private Trip immediately.

---

# 6. 10-Phase Sequential Execution Plan (Follow Strictly)

Execute these 10 phases in order. Do NOT skip ahead until the phase's **Verification Gate** succeeds.

### Phase 1: Monorepo Scaffolding, Docker Compose & Ops Configs
- **Tasks:**
  - Create root `package.json` (Bun workspaces), `tsconfig.base.json`, `.gitignore`, `.env.example`.
  - Write `compose.yml` matching all production services (`web`, `api`, `worker`, `cloudflared`, `postgres`, `redis`, `clamav`, `prometheus`, `grafana`, `otel-collector`), secrets, volumes, and networks (`edge`, `app`, `data`, `egress`) with **zero MinIO references**.
  - Write `ops/prometheus.yml`, `ops/alerts.yml`, and `ops/otel-collector.yaml`.
  - Scaffold `packages/shared` with `env.ts` secret reader, 6 Thai regions, all 77 Thai provinces metadata (including realistic SVG coordinates/paths for every region & province), category definitions, and shared TypeBox/Zod schemas.
- **Verification Gate 1:** Run `bun install`, `bun --filter @tourism/shared typecheck`, and validate `compose.yml` syntax (`docker compose config` if Docker is available). Verify all 77 Thai provinces exist with unique slugs and valid region mappings via a unit check.

### Phase 2: Database Layer (`packages/db`), PostGIS Migrations & Rich Thailand Seed
- **Tasks:**
  - Implement all Drizzle schemas (`users`, `regions`, `provinces`, `places`, `trips`, `trip_provinces`, `trip_items`, `media_assets`, `place_likes`, `trip_likes`).
  - Generate SQL migrations including `postgis` & `pg_trgm` extensions, `GIST` spatial index on `places.location`, and `GIN` indexes.
  - Implement `queries/spatial.ts` (`findPlacesNearPoint`, `makePointGeography`) and `queries/trending.ts`.
  - Build `src/seed/index.ts` seeding:
    - 6 Regions + 77 Provinces.
    - At least **80+ verified Thai places** with accurate coordinates, Thai descriptions, verified categories (strictly matching nature, beaches, temples/culture, local restaurants, cafes, accommodations), and curated category-matched photography URLs across 12 flagship provinces + baseline entries ensuring no province is empty.
    - At least **6 complete Public Community Trip Logs** (including *"ภูกระดึง 3 วัน 2 คืน พิชิตยอดเขาและดูใบเมเปิ้ล"*, *"เชียงใหม่สายคาเฟ่ & แม่กำปอง 3 วัน 2 คืน"*, *"กระบี่-ไร่เลย์ ทะเลแหวก 4 วัน 3 คืน"*, *"อยุธยา One Day Trip ไหว้พระ กินกุ้งเผา"*, etc.) complete with day-by-day `trip_items`, `accommodation_name`, `total_budget`, and `budget_breakdown`.
- **Verification Gate 2:** Run `bun --filter @tourism/db typecheck` and write a schema/seed integrity test confirming zero foreign places exist, every seeded restaurant has `category === 'restaurant'`, and every seeded trip item references a valid place in Thailand.

### Phase 3: Backend Core, Auth, RBAC & Redis Layer (`apps/api`)
- **Tasks:**
  - Bootstrap ElysiaJS on port `4520` with CORS (`WEB_ORIGIN`, credentials `true`), OpenTelemetry + `/metrics`, `/healthz`, and `cf-connecting-ip` Redis rate limiter.
  - Implement Google OAuth 2.0 flow (`/auth/google`, `/auth/google/callback`, `/auth/logout`, `/auth/me`) + dev mock-login helper (`DEV_AUTH_BYPASS` strictly disabled when `NODE_ENV=production`) for local testing.
  - Implement `ADMIN_EMAILS` auto-promotion on login, Redis session store, instant `banned:users` check, and `requireMember` / `requireAdmin` guards.
- **Verification Gate 3:** Run `bun --filter @tourism/api typecheck` and unit-test RBAC guards confirming: Guest gets `401` on protected mutations, banned Member gets `403`, Member gets `403` on `/admin/*`, and Admin gets `200` on `/admin/*`.

### Phase 4: Discovery, Spatial PostGIS, Hybrid Search & Trips APIs (`apps/api`)
- **Tasks:**
  - Implement `routes/geography.ts` (`/regions`, `/provinces`, `/provinces/:slug/hub` with Redis caching).
  - Implement `routes/places.ts`:
    - Unified filter supporting `region`, `provinceSlug`, `category`, AND PostGIS `Near Me` (`lat`, `lng`, `radiusKm`).
    - Place detail (`GET /places/:slug` with view counter increment), Member place proposal (`POST /places/propose` -> `status = 'pending'`), and transactional Like toggle (`POST /places/:id/like`).
  - Implement `routes/search.ts` (instant Thai/English hybrid search with Thai category synonym expansion, no 10-keyword minimum).
  - Implement `routes/trips.ts`:
    - Private planner CRUD (`POST /trips`, `PATCH /trips/:id`, `PUT /trips/:id/items`, `DELETE /trips/:id`), updating `places.trip_inclusions_count`.
    - Publish as Public Review (`POST /trips/:id/publish` validating duration, accommodation, total budget, and review text).
    - Clone Public Trip (`POST /trips/:id/clone` duplicating days & items into caller's Private Trips and incrementing `clones_count`).
    - Like toggle (`POST /trips/:id/like`) and Public Trips feed (`GET /trips` filterable by province, days, max budget, sort `trending | newest`).
- **Verification Gate 4:** Run `bun --filter @tourism/api typecheck` and route tests verifying PostGIS SQL parameter binding, trip cloning logic, and cache invalidation hooks.

### Phase 5: Uploads, Admin Back-Office APIs & Background Worker (`apps/api` + `apps/worker`)
- **Tasks:**
  - Implement `routes/uploads.ts` (R2 presigned `PUT` to `quarantine/*` + scan job trigger) and `routes/ai-planner.ts` (`POST /ai/plan-trip` + `GET /ai/plan-trip/:jobId`).
  - Implement `routes/admin.ts`:
    - Dashboard stats, Places CRUD + Approve/Reject `pending` submissions, Public Trip deletion (cascading R2 object deletion via S3 `DeleteObjectsCommand` + Redis cache invalidation), User role toggle & Ban/Unban (syncing `banned:users` Redis set).
  - Implement `apps/worker`:
    - `lib/clamav.ts` TCP `zINSTREAM\0` scanner + `processors/media-scan.ts` (R2 quarantine -> ClamAV -> R2 public promotion).
    - `processors/ai-planner.ts` (DB-grounded LLM planner over `egress` + deterministic geographic/budget fallback).
    - `processors/trending-sync.ts` repeatable BullMQ job updating `popularity_score` and `trending_score`.
- **Verification Gate 5:** Run `bun --filter @tourism/worker typecheck` and `bun --filter @tourism/api typecheck`. Test ClamAV chunk framing parser and deterministic AI planner output schema.

### Phase 6: Frontend Foundation, Interactive Thailand Map & Discovery Flows (`apps/web`)
- **Tasks:**
  - Configure Next.js standalone build, `next.config.ts` CSP (`connect-src`, `img-src` for R2 & API), Tailwind theme, Thai typography (`Noto Sans Thai`), Eden Treaty client, Auth context + Google Login modal, and Mobile-First layout (desktop navbar + mobile bottom tab bar).
  - Build `ThailandInteractiveMap.tsx`: 6 color-coded Thai regions SVG map with Framer Motion hover/zoom animations, region zoom-in province picker, and mobile-friendly quick region tabs + instant province search combobox.
  - Build Home page (`/`), Explore page (`/explore` featuring the mandatory sticky `LocationScopeBar` with **"ใกล้ฉัน"** GPS radius 5/10/25/50 km and **"เลือกจังหวัด"**), Province Hub page (`/provinces/[slug]`), and Place Detail page (`/places/[slug]` with "เพิ่มลงทริป", Like button, Google Maps pin link, and related community trips).
- **Verification Gate 6:** Audit every screen at `375px` (Mobile), `768px` (Tablet), and `1280px` (Desktop) viewports; verify zero dead-end navigation when clicking any category and run `bun --filter @tourism/web typecheck`.

### Phase 7: Trip Planner, Community Reviews, AI Planner & R2 Uploader UI (`apps/web`)
- **Tasks:**
  - Build `R2ImageUploader.tsx` (presigned upload progress + live ClamAV scan status polling).
  - Build Private Trip Builder (`/my-trips` & `/my-trips/[id]/edit`): day-by-day tabs, stop reordering, per-stop notes/costs, and **"เผยแพร่เป็นรีวิวทริป"** modal capturing `days_count`, `nights_count`, `accommodation_name`, `accommodation_cost`, `total_budget`, `budget_breakdown`, review story, and R2 photo gallery.
  - Build Public Community Trips Feed (`/trips`) and Detail page (`/trips/[slug]`) with itemized THB budget visual bar, hotel card, photo gallery, Like button, and **"คัดลอกแผนทริปนี้ไปปรับต่อ"** button.
  - Build Member Place Proposal page (`/places/new`) and Smart AI Trip & Budget Planner (`/ai-planner` with province, days, style selector, budget estimate breakdown, and **"บันทึกแผนนี้ลงทริปของฉัน"**).
- **Verification Gate 7:** Run `bun --filter @tourism/web typecheck` and verify complete Guest vs Member UX gating (Guest clicking Like/Add to Trip/Clone opens Sign-In modal cleanly).

### Phase 8: Admin Back-Office UI (`/admin` in `apps/web`)
- **Tasks:**
  - Build `/admin` layout (redirects non-admins immediately) with responsive sidebar/tabs:
    1. **ภาพรวมระบบ (`/admin`):** KPI cards + Pending Place Proposals quick-review queue.
    2. **จัดการสถานที่ (`/admin/places`):** Search/filter by province/category/status, full Create/Edit modal (including category fix, lat/lng validation, R2 cover image replacement), Delete confirmation, and Approve/Reject workflow.
    3. **ตรวจสอบรีวิวทริป (`/admin/trips`):** Table/cards of public trip posts & uploaded media with one-click Delete/Unpublish moderation.
    4. **จัดการผู้ใช้งาน (`/admin/users`):** Search members, toggle `member`/`admin` role, and Ban/Unban modal with ban reason input.
- **Verification Gate 8:** Run `bun --filter @tourism/web typecheck` and verify every Admin mutation refreshes UI state and triggers API cache invalidation.

### Phase 9: Production Dockerfiles & Build Pipeline Verification
- **Tasks:**
  - Write production multi-stage `Dockerfile`s for `apps/web` (passing `NEXT_PUBLIC_API_ORIGIN` & `NEXT_PUBLIC_WEB_ORIGIN` `ARG`s at build time), `apps/api`, and `apps/worker` running as non-root `bun`/`nextjs` users.
  - Create `scripts/deploy.sh` and `deploy.md` documenting exact rebuild commands (`docker compose up -d --build web api worker`), database migration & seeding inside the container (`docker compose exec api ...`), Cloudflare Tunnel route mapping (`/` -> `http://tourism-web:3000`, `/api/*` or API subdomain -> `http://tourism-api:4520`), and Cloudflare R2 CORS policy JSON.
- **Verification Gate 9:** Execute full production Next.js build (`bun --filter @tourism/web build`) and workspace-wide typecheck & tests (`bun run typecheck && bun run test`) with zero errors or warnings.

### Phase 10: Final End-to-End Advisor Acceptance Audit
- **Tasks:** Perform a final codebase audit against every advisor critique:
  - [ ] Zero foreign/global locations or toggles exist anywhere.
  - [ ] Every category filter (`restaurant`, `beach`, `nature`, `city`, `culture`, `cafe`, `accommodation`) returns 100% category-accurate Thai items and offers immediate **"ใกล้ฉัน"** + **"เลือกจังหวัด"** filtering.
  - [ ] Search bar has clear Thai helper text and works with single Thai keywords (e.g., `"ชายหาด"`).
  - [ ] Trip system supports full end-to-end Private Planning -> Publishing Public Review (days, stay, budget, photos) -> Community Cloning.
  - [ ] Popular Places & Trending Trips derive strictly from real DB likes/inclusions/clones.
  - [ ] Guest, Member, and Admin permissions + `/admin` Back-Office work end-to-end.
  - [ ] No MinIO dependency remains; Cloudflare R2 + ClamAV pipeline is complete.
