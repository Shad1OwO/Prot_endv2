/**
 * Verification Gate 3 — role matrix:
 *   guest → 401 on protected mutations, banned member → 403,
 *   member → 403 on /admin/*, admin → 200 on /admin/*.
 */
import { describe, expect, test } from "bun:test";
import { buildTestApp } from "./helpers";

const TRIP_ID = "00000000-0000-4000-8000-000000000001";
const PLACE_ID = "00000000-0000-4000-8000-000000000002";

const PROTECTED_MUTATIONS: [string, string, unknown?][] = [
  ["POST", "/api/v1/trips", { title: "ทริปทดสอบ", primaryProvinceId: 1, daysCount: 2, nightsCount: 1 }],
  ["PATCH", `/api/v1/trips/${TRIP_ID}`, { title: "แก้ไขชื่อทริป" }],
  ["PUT", `/api/v1/trips/${TRIP_ID}/items`, { items: [] }],
  ["POST", `/api/v1/trips/${TRIP_ID}/publish`, {}],
  ["POST", `/api/v1/trips/${TRIP_ID}/clone`],
  ["POST", `/api/v1/trips/${TRIP_ID}/like`],
  ["POST", "/api/v1/trips/from-ai-plan", { jobId: "x" }],
  ["POST", `/api/v1/places/${PLACE_ID}/like`],
  ["POST", "/api/v1/places/propose", {}],
  ["POST", "/api/v1/uploads/presign", {}],
  ["POST", `/api/v1/uploads/${PLACE_ID}/complete`],
  ["GET", `/api/v1/uploads/${PLACE_ID}/status`],
  ["GET", "/api/v1/my-trips"],
];

const ADMIN_READS = ["/api/v1/admin/stats", "/api/v1/admin/places", "/api/v1/admin/users", "/api/v1/admin/trips"];

describe("guest", () => {
  test.each(PROTECTED_MUTATIONS)("%s %s → 401 (checked before body validation)", async (method, path, body) => {
    const { request } = buildTestApp();
    const res = await request(method, path, { body });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: string }).error).toBe("unauthorized");
  });

  test.each(ADMIN_READS)("GET %s → 401", async (path) => {
    const { request } = buildTestApp();
    expect((await request("GET", path)).status).toBe(401);
  });

  test("an unknown or forged session id is a guest", async () => {
    const { request } = buildTestApp();
    const res = await request("POST", "/api/v1/trips", { cookie: "tourism_sid=not-a-uuid", body: {} });
    expect(res.status).toBe(401);
    const res2 = await request("POST", "/api/v1/trips", { cookie: `tourism_sid=${crypto.randomUUID()}`, body: {} });
    expect(res2.status).toBe(401);
  });

  test("public reads stay public", async () => {
    const { request } = buildTestApp();
    expect((await request("GET", "/api/v1/geography/tree")).status).toBe(200);
    expect((await request("GET", "/api/v1/trips")).status).toBe(200);
    expect((await request("GET", "/api/v1/places")).status).toBe(200);
    expect((await request("GET", "/api/v1/search?q=ทะเล")).status).toBe(200);
  });
});

describe("banned member", () => {
  test.each(PROTECTED_MUTATIONS)("%s %s → 403 account_banned", async (method, path, body) => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("member", { banned: true });
    const res = await request(method, path, { cookie, body });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("account_banned");
  });

  test("a banned admin is locked out of /admin too", async () => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("admin", { banned: true });
    expect((await request("GET", "/api/v1/admin/stats", { cookie })).status).toBe(403);
  });

  test("the ban applies instantly, without waiting for the session to expire", async () => {
    const { request, login, sessions } = buildTestApp();
    const { cookie, userId } = await login("member");
    expect((await request("GET", "/api/v1/my-trips", { cookie })).status).toBe(200);
    await sessions.setBanned(userId, true);
    expect((await request("GET", "/api/v1/my-trips", { cookie })).status).toBe(403);
  });
});

describe("member", () => {
  test.each(ADMIN_READS)("GET %s → 403", async (path) => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("member");
    const res = await request("GET", path, { cookie });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("forbidden");
  });

  test("admin mutations → 403", async () => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("member");
    expect((await request("POST", `/api/v1/admin/users/${PLACE_ID}/ban`, { cookie, body: { banned: true, reason: "spam spam" } })).status).toBe(403);
    expect((await request("POST", `/api/v1/admin/users/${PLACE_ID}/role`, { cookie, body: { role: "admin" } })).status).toBe(403);
    expect((await request("DELETE", `/api/v1/admin/places/${PLACE_ID}`, { cookie })).status).toBe(403);
  });

  test("member routes → 200", async () => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("member");
    expect((await request("GET", "/api/v1/my-trips", { cookie })).status).toBe(200);
  });
});

describe("admin", () => {
  test.each(ADMIN_READS)("GET %s → 200", async (path) => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("admin");
    const res = await request("GET", path, { cookie });
    expect(res.status).toBe(200);
  });

  test("stats has every category key even on an empty database", async () => {
    const { request, login } = buildTestApp();
    const { cookie } = await login("admin");
    const body = (await (await request("GET", "/api/v1/admin/stats", { cookie })).json()) as { placesByCategory: Record<string, number> };
    expect(Object.keys(body.placesByCategory).sort()).toEqual(["accommodation", "beach", "cafe", "city", "culture", "nature", "restaurant"]);
  });
});
