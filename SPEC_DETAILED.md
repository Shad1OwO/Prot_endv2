# 7. Deep-Dive Architectural Specifications & Edge-Case Contracts

You MUST adhere to all low-level contracts in this section. Do NOT improvise routing prefixes, cookie flags, map coordinates, or container hostnames.

---

## 7.1 Single-Origin Cloudflare Tunnel Routing & SSR Hairpin Prevention
In `compose.yml`, both `NEXT_PUBLIC_WEB_ORIGIN` and `NEXT_PUBLIC_API_ORIGIN` resolve to the exact same public hostname (`https://${APP_HOST}`).
1. **Mandatory `/api` Namespace:**
   - Every ElysiaJS route in `apps/api` MUST live under `/api` (specifically `/api/healthz`, `/api/metrics` internal-only, `/api/auth/*`, and `/api/v1/*`).
   - Cloudflare Tunnel Ingress Rules (documented in `deploy.md`):
     - Path `/api/*` -> `http://tourism-api:4520`
     - Catch-all `/*` -> `http://tourism-web:3000`
   - Never create a Next.js App Router route under `src/app/api/*` so there is zero path collision with ElysiaJS.
2. **Dual-Origin Eden Treaty Client (`apps/web/src/lib/api.ts`):**
   - Browser requests (`typeof window !== 'undefined'`) use `process.env.NEXT_PUBLIC_API_ORIGIN` (`https://${APP_HOST}`) with `credentials: 'include'`.
   - Next.js Server Components / SSR (`typeof window === 'undefined'`) MUST use `process.env.INTERNAL_API_ORIGIN ?? 'http://api:4520'` over the internal Docker `app` network, forwarding incoming `cookie` and `cf-connecting-ip` headers. Add `INTERNAL_API_ORIGIN: http://api:4520` to `services.web.environment` in `compose.yml`.

---

## 7.2 Docker Secrets & Compose Alignment Fixes
Update `compose.yml` with these exact fixes while preserving all existing security boundaries:
1. Attach `secrets: [postgres_password]` to BOTH `services.api` and `services.worker` so `packages/shared/src/env.ts` builds the PostgreSQL connection string directly from `/run/secrets/postgres_password` + `POSTGRES_USER=travelncz` + `POSTGRES_DB=travelapp` + host `postgres:5432` when running in Docker, falling back to `DATABASE_URL` in local `.env`.
2. Ensure `services.worker.depends_on` references ONLY `postgres` (`service_healthy`) and `redis` (`service_healthy`)—zero `minio` references anywhere in `compose.yml`, `volumes`, or `secrets`.
3. Block `/api/metrics` from external requests if `cf-connecting-ip` header is present (only allow internal `prometheus` scrapes from the `app` network).

---

## 7.3 Geographically Accurate Thailand 6-Region / 77-Province SVG Map Pipeline
**CRITICAL RULE:** Never hand-guess or hallucinate SVG `<path>` polygon strings for Thailand's provinces!
1. Create a deterministic build-time generator `packages/shared/scripts/build-thailand-map.ts`:
   - Fetch or bundle a verified open-source GeoJSON/TopoJSON of Thailand's 77 administrative provinces (ADM1 boundaries with ISO `TH-10` through `TH-96` + Bueng Kan `TH-38`).
   - Use `d3-geo` (`geoMercator().fitSize([800, 1400], collection)`) and `geoPath()` to compile simplified, lightweight (<180 KB total) SVG `<path>` strings, centroid `[x, y]` label coordinates, and exact `[minX, minY, width, height]` bounding boxes for:
     - Full Thailand (`viewBox="0 0 800 1400"`)
     - Each of the **6 Regions**:
       - `north` (ภาคเหนือ - 9 provinces, `#10B981` emerald)
       - `northeast` (ภาคตะวันออกเฉียงเหนือ/อีสาน - 20 provinces, `#F59E0B` amber)
       - `central` (ภาคกลาง - 22 provinces including Bangkok, `#3B82F6` blue)
       - `east` (ภาคตะวันออก - 7 provinces, `#06B6D4` cyan)
       - `west` (ภาคตะวันตก - 5 provinces, `#8B5CF6` violet)
       - `south` (ภาคใต้ - 14 provinces, `#F43F5E` coral/rose)
   - Commit the generated static module `packages/shared/src/constants/thailand-map-paths.ts` so runtime builds require zero network access.
2. **Interactive Map UX (`ThailandInteractiveMap.tsx`):**
   - **State 1 (Country Overview):** Displays all 6 regions color-coded. Hovering highlights the region and shows province count + top place count. Clicking a region smoothly animates SVG `viewBox` (via Framer Motion) to that region's bounding box.
   - **State 2 (Region Zoomed):** Individual province polygons within that region become interactive with province Thai name tooltips, place count badges, and a "ย้อนกลับดูทั้งประเทศ" (Reset Zoom) button. Clicking any province navigates to `/provinces/[slug]`.
   - **Mobile Companion Controls (<768px):** Render horizontal scrollable 6-Region pills + an instant searchable Province Drawer/Combobox right beside/below the touch-zoomable map so small-screen tapping is 100% effortless.

---

## 7.4 Authentication, Google OAuth PKCE & Proxy Cookie Security
1. **Cloudflare Tunnel Proxy Awareness:**
   - `apps/api` runs HTTP behind Cloudflare Tunnel. Always construct OAuth `redirect_uri` using `${API_ORIGIN}/api/auth/google/callback` (`https://...`).
2. **OAuth 2.0 + PKCE Flow (`arctic` library or Web Crypto implementation):**
   - `GET /api/auth/google?returnTo=/explore`: Generates `state` and `code_verifier`, stores `{ state, codeVerifier, returnTo }` in short-lived `HttpOnly` cookie (`oauth_state`, `Max-Age=600`, `SameSite=Lax`, `Secure` when `NODE_ENV === 'production'`, `Path=/`), redirects to Google.
   - `GET /api/auth/google/callback`: Validates `state`, exchanges `code` + `code_verifier` for tokens over `edge` network, fetches Google user profile, upserts `users` row:
     - Check if `user.is_banned === true`: if banned, redirect to `/login?error=account_banned` and refuse session creation.
     - Check if `email.toLowerCase()` is in `ADMIN_EMAILS` comma-separated env var: if matched, set `role = 'admin'`.
   - Create `sessionId` (`crypto.randomUUID()`), store in Redis `sess:${sessionId}` (JSON `{ userId, role, email }`, TTL 7 days), and set cookie `tourism_sid` (`HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`, `Max-Age=604800`).

---

## 7.5 Complete REST API Contract & Cache Invalidation Matrix

| Method & Path | Role | Query / Body Parameters | Response & Side Effects |
|---|---|---|---|
| `GET /api/healthz` | Public | None | `{ ok: true, db: "up", redis: "up" }` (`503` if unhealthy) |
| `GET /api/auth/me` | Public | Cookie `tourism_sid` | `{ user: UserDTO \| null }` |
| `POST /api/auth/logout` | Member | Cookie `tourism_sid` | Deletes `sess:{sid}` in Redis, clears cookie |
| `GET /api/v1/geography/tree` | Public | None | Cached 6 regions -> 77 provinces + approved place counts |
| `GET /api/v1/provinces/:slug/hub` | Public | None | Province details, grouped top places, top 6 public province trips |
| `GET /api/v1/places` | Public | `category?`, `region?`, `provinceSlug?`, `lat?`, `lng?`, `radiusKm?` (`5\|10\|25\|50`), `sort?` (`popular\|distance\|newest`), `page`, `limit` | Paginated `PlaceCardDTO[]` (includes `distanceKm` when `lat` & `lng` supplied) |
| `GET /api/v1/places/:slug` | Public | None | Full `PlaceDetailDTO`, increments `views_count` asynchronously, returns related public trips |
| `POST /api/v1/places/propose` | Member | `{ provinceId, districtName, nameTh, nameEn?, category, descriptionTh, tags, latitude, longitude, estimatedCostMin, estimatedCostMax, mediaId? }` | Creates place with `status = 'pending'` |
| `POST /api/v1/places/:id/like` | Member | None | Toggles `place_likes`, updates `likes_count` & `popularity_score` transactionally |
| `GET /api/v1/search` | Public | `q` (1..120 chars), `provinceSlug?`, `category?`, `limit?` | Hybrid Thai synonym + `pg_trgm` + tag search over approved Thai places & public trips |
| `GET /api/v1/trips` | Public | `provinceSlug?`, `daysCount?`, `maxBudget?`, `sort?` (`trending\|newest\|budget_asc`), `page`, `limit` | Paginated public `TripLogCardDTO[]` (`visibility = 'public'`) |
| `GET /api/v1/trips/:slug` | Public | None | Full `TripDetailDTO` (public OR owned private trip), day-by-day stops, gallery (`scan_status = 'clean'`), budget breakdown |
| `GET /api/v1/my-trips` | Member | `visibility?` (`private\|public`) | Caller's own trips |
| `POST /api/v1/trips` | Member | `{ title, primaryProvinceId, daysCount, nightsCount }` | Creates private draft trip |
| `PATCH /api/v1/trips/:id` | Member | Owner only: metadata & budget fields | Updates trip |
| `PUT /api/v1/trips/:id/items` | Member | Owner only: `{ items: [{ placeId, dayNumber, sortOrder, visitNote?, spentAmount? }] }` | Replaces day-by-day stops transactionally & syncs `places.trip_inclusions_count` |
| `POST /api/v1/trips/:id/publish` | Member | Owner only: `{ title, daysCount, nightsCount, accommodationName, accommodationCost?, totalBudget, budgetBreakdown, summaryReview, mediaIds }` | Validates required review fields, sets `visibility = 'public'`, invalidates province/home caches |
| `POST /api/v1/trips/:id/clone` | Member | None (source must be `public`) | Deep-copies stops into a new `private` trip owned by caller, increments source `clones_count` |
| `POST /api/v1/trips/:id/like` | Member | None | Toggles `trip_likes`, updates `likes_count` & `trending_score` |
| `POST /api/v1/ai/plan-trip` | Public/Member | `{ provinceSlug, daysCount (1..10), nightsCount, styles: Category[], groupSize, budgetTier }` | Rate-limited (`10 req / 10 min / IP`); enqueues BullMQ `ai-planner` job -> `{ jobId }` |
| `GET /api/v1/ai/plan-trip/:jobId` | Public/Member | None | `{ status: 'queued'\|'processing'\|'completed'\|'failed', result?: AIPlanResultDTO }` |
| `POST /api/v1/trips/from-ai-plan` | Member | `{ jobId }` | Converts completed Redis AI plan into a saved `private` trip in PostgreSQL |
| `POST /api/v1/uploads/presign` | Member | `{ entityType: 'place'\|'trip', entityId, fileName, mimeType, sizeBytes }` | Validates JPEG/PNG/WEBP <= 8MB -> `{ mediaId, uploadUrl, expiresIn: 300 }` |
| `POST /api/v1/uploads/:mediaId/complete` | Member | Owner only | Sets `scan_status = 'scanning'`, enqueues BullMQ `media-scan` job |
| `GET /api/v1/uploads/:mediaId/status` | Member | Owner only | `{ mediaId, scanStatus, publicUrl, rejectionReason }` |
| `GET /api/v1/admin/stats` | Admin | None | Totals by category, pending place count, public trip count, banned user count, scan queue metrics |
| `GET /api/v1/admin/places` | Admin | `status?`, `provinceSlug?`, `category?`, `q?`, `page` | Full admin place list |
| `POST /api/v1/admin/places` | Admin | Place payload | Creates `approved` place directly, invalidates caches |
| `PATCH /api/v1/admin/places/:id` | Admin | Partial place payload / `{ status: 'approved'\|'rejected' }` | Updates/approves place, invalidates `cache:geography:tree`, `cache:province:hub:*`, `cache:home:highlights` |
| `DELETE /api/v1/admin/places/:id` | Admin | None | Deletes place + associated R2 images, invalidates caches |
| `DELETE /api/v1/admin/trips/:id` | Admin | `{ reason }` | Deletes abusive public trip + deletes all linked R2 objects (`public/*` & `quarantine/*`), invalidates caches |
| `POST /api/v1/admin/users/:id/ban` | Admin | `{ banned: boolean, reason?: string }` | Updates `users.is_banned`, adds/removes `userId` in Redis `banned:users` set, deletes user's `sess:*` keys |
| `POST /api/v1/admin/users/:id/role` | Admin | `{ role: 'member' \| 'admin' }` | Prevents self-demotion of last admin; updates DB + active session role |

---

## 7.6 Frontend Edge-Case & UX State Specifications (`apps/web`)
1. **Geolocation ("ใกล้ฉัน") Fallback States (`LocationScopeBar.tsx`):**
   - **Idle:** Shows `[📍 ใกล้ฉัน]` toggle + `[🗺️ เลือกจังหวัด ▾]` selector.
   - **Locating:** Skeleton cards + spinner *"กำลังค้นหาพิกัดของคุณ..."* (`enableHighAccuracy: false, timeout: 8000, maximumAge: 300000`).
   - **Permission Denied / Timeout / Desktop No-GPS:** Never show a blank error page! Display a friendly Thai banner: *"ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้ — กรุณาเลือกจังหวัดที่ต้องการสำรวจ หรือใช้จุดศูนย์กลางจังหวัดแทน"* and automatically focus/open the Province Picker (with 1-click quick pills: กรุงเทพฯ, เชียงใหม่, ชลบุรี, ภูเก็ต, ขอนแก่น).
2. **ClamAV Cold-Start & Upload UX (`R2ImageUploader.tsx`):**
   - Immediately display a local `URL.createObjectURL(file)` preview with a status pill:
     - `กำลังอัปโหลด...` (progress %) -> `กำลังสแกนความปลอดภัย...` (polls `/uploads/:id/status` every 2s up to 60s) -> `✅ ปลอดภัย พร้อมแสดงผล` or `❌ ไฟล์ไม่ผ่านการตรวจสอบ`.
   - Configure BullMQ `media-scan` job options with `{ attempts: 8, backoff: { type: 'exponential', delay: 10000 } }` so if `clamav` is still loading signatures during the first 60s after container startup, jobs retry cleanly without failing.
3. **Thai Search Synonym Dictionary (`packages/shared/src/constants/search-synonyms.ts`):**
   - Map natural Thai phrases directly to category filters + tag expansions before hitting SQL:
     - `["ทะเล", "ชายหาด", "หาด", "เกาะ", "ดำน้ำ"]` -> boost `category = 'beach'`
     - `["ภูเขา", "ดอย", "น้ำตก", "อุทยาน", "เดินป่า", "กางเต็นท์", "หมอก"]` -> boost `category = 'nature'`
     - `["วัด", "ไหว้พระ", "เมืองเก่า", "โบราณสถาน", "พิพิธภัณฑ์"]` -> boost `category = 'culture'`
     - `["ร้านอาหาร", "ของกิน", "ร้านเด็ด", "ซีฟู้ด", "สตรีทฟู้ด"]` -> boost `category = 'restaurant'`
     - `["คาเฟ่", "กาแฟ", "ร้านขนม", "จุดเช็กอิน"]` -> boost `category = 'cafe'`
     - `["ที่พัก", "โรงแรม", "รีสอร์ต", "โฮมสเตย์"]` -> boost `category = 'accommodation'`

---

## 7.7 Exact Observability Configs (`ops/`)
Ensure all containers in `compose.yml` boot cleanly without config errors:
1. **`ops/otel-collector.yaml`:**
   - Receivers: `otlp` on `0.0.0.0:4317` (gRPC) and `0.0.0.0:4318` (HTTP).
   - Processors: `batch`.
   - Exporters: `prometheus` on `0.0.0.0:8889` (namespace `tourism`) and `debug` (verbosity `basic`).
2. **`ops/prometheus.yml`:**
   - Scrape interval `15s`, rule file `/etc/prometheus/alerts.yml`.
   - Scrape targets on internal `app` network: `otel-collector:8889` and `api:4520` (`metrics_path: /api/metrics`).
3. **`ops/alerts.yml`:**
   - Define valid Prometheus alert group `tourism_platform_alerts` (`ApiDown`, `HighHttp5xxRate`, `MediaScanFailures`).

---

## 7.8 Environment Variable Matrix (`.env.example`)
Document and validate every variable at startup using TypeBox/Zod:
- `APP_HOST=travel.example.com`
- `CLOUDFLARE_TUNNEL_TOKEN=`
- `REDIS_PASSWORD=`
- `DATABASE_URL=postgresql://travelncz:localdevpass@localhost:5432/travelapp` (used locally when `/run/secrets/postgres_password` is absent)
- `REDIS_URL=redis://:localredispass@localhost:6379`
- `GOOGLE_CLIENT_ID=`
- `GOOGLE_CLIENT_SECRET=`
- `ADMIN_EMAILS=advisor@example.com,teamlead@example.com`
- `R2_ACCOUNT_ID=`
- `R2_ACCESS_KEY_ID=`
- `R2_SECRET_ACCESS_KEY=`
- `R2_BUCKET_NAME=tourism-media`
- `NEXT_PUBLIC_R2_PUBLIC_URL=https://media.travel.example.com`
- `CLAMAV_HOST=clamav`
- `CLAMAV_PORT=3310`
- `AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`
- `AI_API_KEY=`
- `AI_MODEL=gemini-2.5-flash`
- `OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318`

---

## 7.9 Granular File-by-File Subtask Checklist (Execute Inside Phases 1–10)

Use this checklist to track exact progress inside each phase:
- **Phase 1 Subtasks:**
  - `1.1` Root `package.json`, `tsconfig.base.json`, `.env.example`, `.gitignore`, `./secrets/.gitkeep`.
  - `1.2` `compose.yml` (R2-ready, no MinIO, `INTERNAL_API_ORIGIN`, `postgres_password` secret mounted on `api` & `worker`).
  - `1.3` `ops/otel-collector.yaml`, `ops/prometheus.yml`, `ops/alerts.yml`.
  - `1.4` `packages/shared`: `env.ts`, `regions.ts`, `provinces.ts` (all 77), `categories.ts`, `search-synonyms.ts`, `scripts/build-thailand-map.ts` -> generated `thailand-map-paths.ts`, and DTO schemas.
- **Phase 2 Subtasks:**
  - `2.1` `packages/db/src/schema/*` (Drizzle tables + relations).
  - `2.2` `packages/db/migrations/0000_init.sql` (`postgis`, `pg_trgm`, GIST/GIN indexes) + programmatic migrator `packages/db/src/migrate.ts`.
  - `2.3` `packages/db/src/queries/spatial.ts` & `trending.ts`.
  - `2.4` `packages/db/src/seed/*` (6 regions, 77 provinces, 80+ verified Thai places, 6 complete public community trip logs) + integrity unit tests.
- **Phase 3 Subtasks:**
  - `3.1` `apps/api/src/services/redis.ts`, `r2.ts`, `queues.ts`.
  - `3.2` `apps/api/src/plugins/telemetry.ts`, `rate-limit.ts` (`cf-connecting-ip`), `auth.ts` (PKCE + Redis session + instant ban set), `rbac.ts`.
  - `3.3` `apps/api/src/routes/health.ts` & `auth.ts` + RBAC unit tests.
- **Phase 4 Subtasks:**
  - `4.1` `apps/api/src/routes/geography.ts` & `places.ts` (category + province + PostGIS `ST_DWithin` radius).
  - `4.2` `apps/api/src/routes/search.ts` (Thai synonym boost + `pg_trgm` + tag overlap).
  - `4.3` `apps/api/src/routes/trips.ts` (private CRUD, day-item sync, publish validation, public feed, 1-click clone, likes).
- **Phase 5 Subtasks:**
  - `5.1` `apps/api/src/routes/uploads.ts`, `ai-planner.ts`, and `admin.ts` (full moderation + R2 deletion + cache invalidation).
  - `5.2` `apps/worker/src/lib/clamav.ts` (`zINSTREAM\0` TCP client) + `processors/media-scan.ts` (exponential retry).
  - `5.3` `apps/worker/src/processors/ai-planner.ts` (LLM + deterministic fallback) & `trending-sync.ts`.
- **Phase 6 Subtasks:**
  - `6.1` `apps/web/next.config.ts` (standalone + dynamic CSP), `lib/api.ts` (dual SSR/browser origin), Mobile-First shell & navigation.
  - `6.2` `ThailandInteractiveMap.tsx` (compiled 77-province GeoJSON SVG paths + 6-region Framer Motion zoom + mobile selector).
  - `6.3` Home (`/`), Explore (`/explore` + `LocationScopeBar.tsx` with GPS permission fallback), Province Hub (`/provinces/[slug]`), Place Detail (`/places/[slug]`).
- **Phase 7 Subtasks:**
  - `7.1` `R2ImageUploader.tsx` + Member Place Proposal (`/places/new`).
  - `7.2` Private Trip Builder (`/my-trips`, `/my-trips/[id]/edit`, `TripDayOrganizer.tsx`, Publish Review modal).
  - `7.3` Public Community Trip Logs (`/trips`, `/trips/[slug]` with budget bar + Clone button) & AI Planner (`/ai-planner` + Save to My Trips).
- **Phase 8 Subtasks:**
  - `8.1` `/admin` guarded layout + KPI & Pending Proposals queue (`/admin`).
  - `8.2` Places CRUD & Approval UI (`/admin/places`), Trip Moderation UI (`/admin/trips`), User Role & Ban UI (`/admin/users`).
- **Phase 9 & 10 Subtasks:**
  - `9.1` Multi-stage `Dockerfile`s for `web`, `api` (including `migrate` & `seed` CLI commands), and `worker`.
  - `9.2` `scripts/deploy.sh`, `deploy.md` (Cloudflare Tunnel routes, R2 CORS JSON, zero-cache rebuild commands).
  - `10.1` Full workspace `typecheck`, unit/integration test suite, `next build`, and final 7-point Advisor Acceptance Checklist sign-off.
