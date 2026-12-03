import { describe, expect, test } from "bun:test";
import { decodeOAuthState, pkceChallenge, safeReturnTo } from "../src/plugins/auth";
import { buildTestApp } from "./helpers";

function setCookies(res: Response): string[] {
  return res.headers.getSetCookie();
}

describe("Google OAuth PKCE", () => {
  test("RFC 7636 S256 challenge for the spec's test vector", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  test("GET /api/auth/google sets a short-lived HttpOnly oauth_state cookie and redirects to Google", async () => {
    const { request } = buildTestApp();
    const res = await request("GET", "/api/auth/google?returnTo=/explore");
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("redirect_uri")).toBe("http://localhost:4520/api/auth/google/callback");
    const cookie = setCookies(res).find((c) => c.startsWith("oauth_state="))!;
    expect(cookie).toContain("Max-Age=600");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Secure");
    const payload = decodeOAuthState(cookie.split(";")[0]!.slice("oauth_state=".length));
    expect(payload?.returnTo).toBe("/explore");
    expect(payload?.state).toBe(location.searchParams.get("state")!);
    expect(await pkceChallenge(payload!.codeVerifier)).toBe(location.searchParams.get("code_challenge")!);
  });

  test("cookies are Secure in production", async () => {
    const { request } = buildTestApp({ config: { isProduction: true } });
    const res = await request("GET", "/api/auth/google");
    expect(setCookies(res).find((c) => c.startsWith("oauth_state="))).toContain("Secure");
  });

  test("callback with a mismatched state is refused", async () => {
    const { request } = buildTestApp();
    const start = await request("GET", "/api/auth/google");
    const cookie = setCookies(start).find((c) => c.startsWith("oauth_state="))!.split(";")[0]!;
    const res = await request("GET", "/api/auth/google/callback?code=abc&state=forged", { cookie });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=oauth_state");
  });

  test("open redirects are neutralised", () => {
    expect(safeReturnTo("//evil.example")).toBe("/");
    expect(safeReturnTo("https://evil.example")).toBe("/");
    expect(safeReturnTo("/\\evil.example")).toBe("/");
    expect(safeReturnTo("/trips/abc?x=1")).toBe("/trips/abc?x=1");
  });
});

describe("sessions", () => {
  test("GET /api/auth/me is public and returns null for guests", async () => {
    const { request } = buildTestApp();
    const res = await request("GET", "/api/auth/me");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: null });
  });

  test("logout deletes sess:{sid} and clears the cookie", async () => {
    const { request, login, redis } = buildTestApp();
    const { sid, cookie } = await login("member");
    expect(await redis.get(`sess:${sid}`)).not.toBeNull();
    const res = await request("POST", "/api/auth/logout", { cookie });
    expect(res.status).toBe(200);
    expect(await redis.get(`sess:${sid}`)).toBeNull();
    expect(setCookies(res).find((c) => c.startsWith("tourism_sid="))).toContain("Max-Age=0");
  });

  test("dev-login does not exist unless DEV_AUTH_BYPASS is enabled outside production", async () => {
    const { request } = buildTestApp({ config: { devAuthEnabled: false } });
    const res = await request("POST", "/api/auth/dev-login", { body: {} });
    expect(res.status).toBe(404);
  });

  test("a ban or role change reaches every live session", async () => {
    const { sessions, login } = buildTestApp();
    const userId = crypto.randomUUID();
    const a = await login("member", { userId });
    const b = await login("member", { userId });
    expect(await sessions.updateRoleForUser(userId, "admin")).toBe(2);
    expect((await sessions.get(a.sid))?.role).toBe("admin");
    expect(await sessions.destroyAllForUser(userId)).toBe(2);
    expect(await sessions.get(b.sid)).toBeNull();
  });
});

describe("health & metrics", () => {
  test("/api/healthz reports 503 when Redis is down", async () => {
    const { request, redis } = buildTestApp();
    redis.available = false;
    const res = await request("GET", "/api/healthz");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "up", redis: "down" });
  });

  test("/api/metrics is internal-only: requests through Cloudflare get 404", async () => {
    const { request } = buildTestApp();
    await request("GET", "/api/healthz");
    await Bun.sleep(5); // afterResponse hooks run after the response is handed back
    const internal = await request("GET", "/api/metrics");
    expect(internal.status).toBe(200);
    const text = await internal.text();
    expect(text).toContain("tourism_http_requests_total");
    expect(text).toContain('tourism_dependency_up{dependency="postgres"} 1');
    const external = await request("GET", "/api/metrics", { headers: { "cf-connecting-ip": "203.0.113.9" } });
    expect(external.status).toBe(404);
  });
});
