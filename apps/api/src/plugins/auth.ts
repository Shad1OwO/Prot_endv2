import { Elysia } from "elysia";
import type { UserRole } from "@tourism/shared";
import type { AppDeps } from "../context";
import { SESSION_COOKIE, isSessionId } from "../services/sessions";
import { clientIp } from "./rate-limit";

/** The caller as seen by route handlers. `null` = guest. */
export interface Viewer {
  sessionId: string;
  userId: string;
  role: UserRole;
  email: string;
  /** Read from the Redis `banned:users` set on every request — bans apply instantly. */
  banned: boolean;
}

// ---------------------------------------------------------------- PKCE (RFC 7636) via Web Crypto
function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(byteLength = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function pkceChallenge(codeVerifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
  return base64Url(new Uint8Array(digest));
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  returnTo: string;
}

export function encodeOAuthState(payload: OAuthStatePayload): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeOAuthState(raw: unknown): OAuthStatePayload | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return null;
  try {
    const padded = raw.replace(/-/g, "+").replace(/_/g, "/");
    const json = new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)));
    const value = JSON.parse(json) as Partial<OAuthStatePayload>;
    if (typeof value.state !== "string" || typeof value.codeVerifier !== "string" || typeof value.returnTo !== "string") {
      return null;
    }
    return { state: value.state, codeVerifier: value.codeVerifier, returnTo: safeReturnTo(value.returnTo) };
  } catch {
    return null;
  }
}

/** Only same-site relative paths: blocks `//evil.com`, `/\evil.com` and absolute URLs. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\r\n]/.test(value)) return "/";
  return value;
}

/** Timing-safe string comparison for the OAuth `state`. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const OAUTH_STATE_MAX_AGE_SECONDS = 600;

export function cookieOptions(isProduction: boolean, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProduction,
    path: "/",
    maxAge,
  };
}

/**
 * Resolves the session cookie to a Viewer on every request. Unknown or expired
 * session ids resolve to a guest; Redis failures are treated as guest too (fail closed).
 */
export function authPlugin(deps: Pick<AppDeps, "sessions">) {
  return new Elysia({ name: "auth" }).derive({ as: "global" }, async ({ cookie, request, server }) => {
    const ip = clientIp(request, server?.requestIP(request)?.address);
    const sid = cookie[SESSION_COOKIE]?.value;
    if (!isSessionId(sid)) return { viewer: null as Viewer | null, ip };
    try {
      const session = await deps.sessions.get(sid);
      if (!session) return { viewer: null as Viewer | null, ip };
      const banned = await deps.sessions.isBanned(session.userId);
      const viewer: Viewer = { sessionId: sid, userId: session.userId, role: session.role, email: session.email, banned };
      return { viewer: viewer as Viewer | null, ip };
    } catch (error) {
      console.error("[auth] session lookup failed", error);
      return { viewer: null as Viewer | null, ip };
    }
  });
}
