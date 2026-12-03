/**
 * Verification Gates 4 & 5 — PostGIS parameter binding, search analysis, 1-click
 * clone, cache invalidation, publish validation, AI rate limiting, uploads, bans.
 * The SQL layer is a recording fake: assertions check the exact statements sent.
 */
import { describe, expect, test } from "bun:test";
import { places, tripItems, trips } from "@tourism/db";
import { aiPlanRedisKey, REDIS_KEYS } from "@tourism/shared";
import { likePattern } from "../src/routes/search";
import { buildTestApp, rowFor, scripted } from "./helpers";

const NOW = "2026-11-20T08:00:00.000Z";
const SOURCE_ID = "11111111-1111-4111-8111-111111111111";
const COPY_ID = "22222222-2222-4222-8222-222222222222";
const PLACE_ID = "33333333-3333-4333-8333-333333333333";
const AUTHOR_ID = "44444444-4444-4444-8444-444444444444";

function tripRow(overrides: Record<string, unknown>) {
  return rowFor(trips, {
    id: SOURCE_ID,
    userId: AUTHOR_ID,
    primaryProvinceId: 5,
    title: "ภูกระดึง 3 วัน 2 คืน",
    slug: "phu-kradueng-3d2n",
    visibility: "public",
    daysCount: 3,
    nightsCount: 2,
    accommodationName: "บ้านพักวังกวาง",
    accommodationCost: 1200,
    totalBudget: 4200,
    budgetBreakdown: { food: 1000, stay: 1200, transport: 1500, activities: 300, other: 200 },
    summaryReview: "เดินขึ้นภูกระดึงสนุกมาก วิวผาหล่มสักสวยที่สุด",
    coverImageUrl: null,
    clonedFromTripId: null,
    likesCount: 4,
    clonesCount: 0,
    viewsCount: 10,
    trendingScore: 1,
    publishedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  });
}

async function seedCaches(redis: { setEx(k: string, v: string, t: number): Promise<void> }) {
  await redis.setEx(REDIS_KEYS.geographyTree, "{}", 3600);
  await redis.setEx(REDIS_KEYS.homeHighlights, "{}", 300);
  await redis.setEx(REDIS_KEYS.provinceHub("loei"), "{}", 600);
  await redis.setEx(REDIS_KEYS.provinceHub("chiang-mai"), "{}", 600);
}

describe("places: PostGIS radius search", () => {
  test("lat/lng are bound as parameters (lng first) and km become metres", async () => {
    const { request, queries } = buildTestApp();
    const res = await request("GET", "/api/v1/places?lat=18.7883&lng=98.9853&radiusKm=10&category=cafe");
    expect(res.status).toBe(200);
    const q = queries.find((x) => x.sql.includes("ST_DWithin") && x.sql.includes("ST_Distance"))!;
    expect(q).toBeDefined();
    expect(q.sql).not.toContain("98.9853");
    expect(q.sql).toContain("ST_MakePoint($");
    const lngIdx = q.params.indexOf(98.9853);
    const latIdx = q.params.indexOf(18.7883);
    expect(lngIdx).toBeGreaterThanOrEqual(0);
    expect(latIdx).toBe(lngIdx + 1);
    expect(q.params).toContain(10000);
    expect(q.params).toContain("approved");
    expect(q.params).toContain("cafe");
  });

  test("radius must be 5/10/25/50 and lat/lng come in pairs", async () => {
    const { request } = buildTestApp();
    expect((await request("GET", "/api/v1/places?lat=13.7&lng=100.5&radiusKm=7")).status).toBe(422);
    expect((await request("GET", "/api/v1/places?lat=13.7")).status).toBe(422);
  });
});

describe("search", () => {
  test("a single Thai phrase without spaces is analysed into category + province", async () => {
    const { request, queries } = buildTestApp();
    const res = await request("GET", `/api/v1/search?q=${encodeURIComponent("คาเฟ่เชียงใหม่")}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { interpreted: { categories: string[]; provinces: { slug: string }[] } };
    expect(body.interpreted.categories).toEqual(["cafe"]);
    expect(body.interpreted.provinces.map((p) => p.slug)).toEqual(["chiang-mai"]);
    const placeQuery = queries.find((q) => q.sql.includes("similarity("))!;
    expect(placeQuery.params).toContain("chiang-mai");
    expect(placeQuery.sql).toContain("&&");
  });

  test("one character is enough", async () => {
    const { request } = buildTestApp();
    expect((await request("GET", "/api/v1/search?q=a")).status).toBe(200);
    expect((await request("GET", "/api/v1/search?q=")).status).toBe(422);
  });

  test("LIKE wildcards in user input are escaped", () => {
    expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
  });
});

describe("trips: 1-click clone", () => {
  function cloneApp(sourceVisibility: "public" | "private") {
    return buildTestApp({
      responder: scripted([
        { match: /from "trips" where "trips"\."id" = \$1 limit \$2 for update/, values: [tripRow({ visibility: sourceVisibility })] },
        { match: /^insert into "trips"/, values: [tripRow({ id: COPY_ID, slug: "copy-abc123", visibility: "private", clonedFromTripId: SOURCE_ID })] },
        {
          match: /from "trip_items" where "trip_items"\."trip_id" = \$1/,
          values: [rowFor(tripItems, { id: crypto.randomUUID(), tripId: SOURCE_ID, placeId: PLACE_ID, dayNumber: 1, sortOrder: 0, visitNote: "ขึ้นเขาเช้า", spentAmount: 300 })],
        },
        { match: /from "trip_provinces"/, values: [[5]] },
        { match: /^update "trips" set "clones_count"/, values: [[1]] },
      ]),
    });
  }

  test("deep-copies stops into a private trip, bumps clones_count and invalidates caches", async () => {
    const { request, login, queries, redis } = cloneApp("public");
    await seedCaches(redis);
    const { cookie, userId } = await login("member");
    const res = await request("POST", `/api/v1/trips/${SOURCE_ID}/clone`, { cookie });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: COPY_ID, slug: "copy-abc123", sourceClonesCount: 1 });

    const insertTrip = queries.find((q) => q.sql.startsWith('insert into "trips"'))!;
    expect(insertTrip.params).toContain(userId);
    expect(insertTrip.params).toContain(SOURCE_ID);
    expect(insertTrip.params).toContain("private");
    const insertItems = queries.find((q) => q.sql.startsWith('insert into "trip_items"'))!;
    expect(insertItems.params).toEqual(expect.arrayContaining([COPY_ID, PLACE_ID, 1, 0, "ขึ้นเขาเช้า"]));
    expect(queries.some((q) => q.sql.startsWith('update "trips" set "clones_count"'))).toBe(true);
    expect(queries.some((q) => q.sql.includes("trip_inclusions_count"))).toBe(true);

    expect(await redis.get(REDIS_KEYS.geographyTree)).toBeNull();
    expect(await redis.get(REDIS_KEYS.homeHighlights)).toBeNull();
    expect(await redis.get(REDIS_KEYS.provinceHub("loei"))).toBeNull();
  });

  test("private trips cannot be cloned", async () => {
    const { request, login, queries } = cloneApp("private");
    const { cookie } = await login("member");
    const res = await request("POST", `/api/v1/trips/${SOURCE_ID}/clone`, { cookie });
    expect(res.status).toBe(404);
    expect(queries.some((q) => q.sql.startsWith('insert into "trips"'))).toBe(false);
  });
});

describe("trips: publish validation", () => {
  const valid = {
    title: "ภูกระดึง 3 วัน 2 คืน",
    daysCount: 3,
    nightsCount: 2,
    accommodationName: "บ้านพักวังกวาง",
    totalBudget: 4200,
    budgetBreakdown: { food: 1000, stay: 1200, transport: 1500, activities: 300, other: 200 },
    summaryReview: "เดินขึ้นภูกระดึงสนุกมาก วิวผาหล่มสักสวยที่สุด แนะนำให้ไปช่วงหนาว",
    mediaIds: [],
  };

  test.each([
    ["breakdown does not add up", { ...valid, totalBudget: 9999 }],
    ["review shorter than 30 characters", { ...valid, summaryReview: "สนุกมาก" }],
    ["overnight trip without accommodation", { ...valid, accommodationName: null }],
    ["more nights than days", { ...valid, nightsCount: 4 }],
  ])("%s → 422", async (_label, body) => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("member");
    expect((await request("POST", `/api/v1/trips/${SOURCE_ID}/publish`, { cookie, body })).status).toBe(422);
  });

  test("only the owner may publish", async () => {
    const { request, login } = buildTestApp({
      responder: scripted([{ match: /from "trips" where "trips"\."id" = \$1/, values: [tripRow({ visibility: "private" })] }]),
    });
    const { cookie } = await login("member");
    expect((await request("POST", `/api/v1/trips/${SOURCE_ID}/publish`, { cookie, body: valid })).status).toBe(403);
  });
});

describe("admin moderation", () => {
  test("approving a place invalidates geography tree, every province hub and home highlights", async () => {
    const { request, login, redis } = buildTestApp({
      responder: scripted([
        {
          match: /from "places" where "places"\."id" = \$1/,
          values: [
            rowFor(places, {
              id: PLACE_ID, provinceId: 5, districtName: "ภูกระดึง", nameTh: "ผาหล่มสัก", nameEn: "Pha Lom Sak", slug: "pha-lom-sak",
              category: "nature", descriptionTh: "จุดชมวิวยอดนิยมบนภูกระดึง", tags: ["ภูเขา"], latitude: 16.86, longitude: 101.79,
              estimatedCostMin: 0, estimatedCostMax: 0, status: "pending", likesCount: 0, tripInclusionsCount: 0, viewsCount: 0,
              popularityScore: 0, createdAt: NOW, updatedAt: NOW,
            }),
          ],
        },
        { match: /^update "places"/, values: [[PLACE_ID, "pha-lom-sak", "approved"]] },
      ]),
    });
    await seedCaches(redis);
    const { cookie } = await login("admin");
    const res = await request("PATCH", `/api/v1/admin/places/${PLACE_ID}`, { cookie, body: { status: "approved" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: PLACE_ID, slug: "pha-lom-sak", status: "approved" });
    for (const key of [REDIS_KEYS.geographyTree, REDIS_KEYS.homeHighlights, REDIS_KEYS.provinceHub("loei"), REDIS_KEYS.provinceHub("chiang-mai")]) {
      expect(await redis.get(key)).toBeNull();
    }
  });

  test("ban: DB flag, Redis ban set, and every session of the user is revoked", async () => {
    const target = crypto.randomUUID();
    const { request, login, redis } = buildTestApp({
      responder: scripted([{ match: /^update "users"/, values: [[target, true]] }]),
    });
    const victim = await login("member", { userId: target });
    const { cookie } = await login("admin");
    const res = await request("POST", `/api/v1/admin/users/${target}/ban`, { cookie, body: { banned: true, reason: "สแปมรีวิวปลอม" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, isBanned: true, revokedSessions: 1 });
    expect(await redis.sIsMember(REDIS_KEYS.bannedUsers, target)).toBe(true);
    expect((await request("GET", "/api/v1/my-trips", { cookie: victim.cookie })).status).toBe(401);
  });

  test("a ban needs a reason, and admins cannot ban themselves", async () => {
    const { request, login } = buildTestApp();
    const admin = await login("admin");
    expect((await request("POST", `/api/v1/admin/users/${crypto.randomUUID()}/ban`, { cookie: admin.cookie, body: { banned: true } })).status).toBe(422);
    expect(
      (await request("POST", `/api/v1/admin/users/${admin.userId}/ban`, { cookie: admin.cookie, body: { banned: true, reason: "test test" } })).status,
    ).toBe(409);
  });

  test("the last admin cannot be demoted", async () => {
    const { request, login } = buildTestApp({
      responder: scripted([
        { match: /select "id", "role" from "users"/, values: [[AUTHOR_ID, "admin"]] },
        { match: /count\(\*\)::int from "users"/, values: [[1]] },
      ]),
    });
    const { cookie } = await login("admin", { userId: AUTHOR_ID });
    const res = await request("POST", `/api/v1/admin/users/${AUTHOR_ID}/role`, { cookie, body: { role: "member" } });
    expect(res.status).toBe(409);
  });

  test("promotion rewrites the role inside live sessions", async () => {
    const target = crypto.randomUUID();
    const { request, login, sessions } = buildTestApp({
      responder: scripted([{ match: /select "id", "role" from "users"/, values: [[target, "member"]] }]),
    });
    const member = await login("member", { userId: target });
    const { cookie } = await login("admin");
    const res = await request("POST", `/api/v1/admin/users/${target}/role`, { cookie, body: { role: "admin" } });
    expect(res.status).toBe(200);
    expect((await sessions.get(member.sid))?.role).toBe("admin");
  });
});

describe("AI planner", () => {
  const plan = { provinceSlug: "chiang-mai", daysCount: 3, nightsCount: 2, styles: ["cafe", "nature"], groupSize: 2, budgetTier: "standard" };

  test("10 requests / 10 minutes / IP, then 429 with Retry-After", async () => {
    const { request, queues } = buildTestApp();
    const headers = { "cf-connecting-ip": "198.51.100.7" };
    for (let i = 0; i < 10; i++) expect((await request("POST", "/api/v1/ai/plan-trip", { body: plan, headers })).status).toBe(202);
    const limited = await request("POST", "/api/v1/ai/plan-trip", { body: plan, headers });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(queues.aiPlans).toHaveLength(10);
    // Another client is unaffected.
    expect((await request("POST", "/api/v1/ai/plan-trip", { body: plan, headers: { "cf-connecting-ip": "198.51.100.8" } })).status).toBe(202);
  });

  test("unknown provinces and >10 days are rejected", async () => {
    const { request } = buildTestApp();
    expect((await request("POST", "/api/v1/ai/plan-trip", { body: { ...plan, provinceSlug: "atlantis" } })).status).toBe(422);
    expect((await request("POST", "/api/v1/ai/plan-trip", { body: { ...plan, daysCount: 11 } })).status).toBe(422);
  });

  test("status goes queued → completed once the worker stores the result", async () => {
    const { request, redis } = buildTestApp();
    const { jobId } = (await (await request("POST", "/api/v1/ai/plan-trip", { body: plan })).json()) as { jobId: string };
    expect(await (await request("GET", `/api/v1/ai/plan-trip/${jobId}`)).json()).toEqual({ jobId, status: "queued" });
    await redis.setEx(aiPlanRedisKey(jobId), JSON.stringify({ jobId, titleTh: "เชียงใหม่ 3 วัน" }), 1800);
    const done = (await (await request("GET", `/api/v1/ai/plan-trip/${jobId}`)).json()) as { status: string };
    expect(done.status).toBe("completed");
    expect((await request("GET", `/api/v1/ai/plan-trip/${crypto.randomUUID()}`)).status).toBe(404);
  });
});

describe("uploads", () => {
  const ok = { entityType: "trip", fileName: "view.jpg", mimeType: "image/jpeg", sizeBytes: 1_200_000 };

  test("only JPEG/PNG/WEBP up to 8 MB", async () => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("member");
    expect((await request("POST", "/api/v1/uploads/presign", { cookie, body: { ...ok, mimeType: "image/gif" } })).status).toBe(422);
    expect((await request("POST", "/api/v1/uploads/presign", { cookie, body: { ...ok, sizeBytes: 8 * 1024 * 1024 + 1 } })).status).toBe(422);
  });

  test("presign targets quarantine/ and records a pending_upload row", async () => {
    const { request, login, queries } = buildTestApp();
    const { cookie, userId } = await login("member");
    const res = await request("POST", "/api/v1/uploads/presign", { cookie, body: ok });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { mediaId: string; objectKey: string; expiresIn: number; requiredHeaders: Record<string, string> };
    expect(body.objectKey).toBe(`quarantine/${body.mediaId}.jpg`);
    expect(body.expiresIn).toBe(300);
    expect(body.requiredHeaders).toEqual({ "Content-Type": "image/jpeg" });
    const insert = queries.find((q) => q.sql.startsWith('insert into "media_assets"'))!;
    expect(insert.params).toEqual(expect.arrayContaining([body.mediaId, userId, "trip", body.objectKey, "pending_upload"]));
  });

  test("complete moves the file to scanning and enqueues a ClamAV scan", async () => {
    const mediaId = crypto.randomUUID();
    const { request, login, queues } = buildTestApp({
      responder: scripted([
        {
          match: /from "media_assets" where/,
          values: [[mediaId, AUTHOR_ID, "trip", null, `quarantine/${mediaId}.jpg`, null, null, "image/jpeg", 1000, "a.jpg", "pending_upload", null, NOW, NOW]],
        },
      ]),
    });
    const { cookie } = await login("member", { userId: AUTHOR_ID });
    const res = await request("POST", `/api/v1/uploads/${mediaId}/complete`, { cookie });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { scanStatus: string }).scanStatus).toBe("scanning");
    expect(queues.mediaScans).toEqual([mediaId]);
  });
});
