import { Elysia, status } from "elysia";
import { z } from "zod";
import { eq, sessions as sessionRows, users, type Database, type UserRow } from "@tourism/db";
import { ROLES, type UserDTO, type UserRole } from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError, toUserDTO } from "../lib/http";
import {
  OAUTH_STATE_MAX_AGE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  constantTimeEqual,
  cookieOptions,
  decodeOAuthState,
  encodeOAuthState,
  pkceChallenge,
  randomToken,
  safeReturnTo,
} from "../plugins/auth";
import { rbacPlugin } from "../plugins/rbac";
import { OAUTH_STATE_COOKIE, SESSION_COOKIE } from "../services/sessions";

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

const googleProfileSchema = z.object({
  sub: z.string().min(1),
  email: z.email(),
  email_verified: z.boolean().optional(),
  name: z.string().optional(),
  picture: z.string().optional(),
});

/**
 * Links by Google id first, then by e-mail (e.g. a dev-login account later
 * signing in with Google), else inserts. ADMIN_EMAILS promote but never demote.
 */
export async function upsertUser(
  db: Database,
  profile: { googleId: string; email: string; name: string; avatarUrl: string | null },
  adminEmails: string[],
  requestedRole?: UserRole,
): Promise<UserRow> {
  const email = profile.email.toLowerCase();
  const promote = adminEmails.includes(email) || requestedRole === "admin";
  const now = new Date();
  const [byGoogle] = await db.select().from(users).where(eq(users.googleId, profile.googleId)).limit(1);
  const existing = byGoogle ?? (await db.select().from(users).where(eq(users.email, email)).limit(1))[0];
  if (existing) {
    const [updated] = await db
      .update(users)
      .set({
        googleId: profile.googleId,
        email,
        name: profile.name,
        avatarUrl: profile.avatarUrl ?? existing.avatarUrl,
        role: promote ? "admin" : existing.role,
        updatedAt: now,
      })
      .where(eq(users.id, existing.id))
      .returning();
    return updated ?? existing;
  }
  const [created] = await db
    .insert(users)
    .values({ googleId: profile.googleId, email, name: profile.name, avatarUrl: profile.avatarUrl, role: promote ? "admin" : "member" })
    .returning();
  if (!created) throw new Error("user insert returned no row");
  return created;
}

async function exchangeCodeForProfile(
  deps: Pick<AppDeps, "config" | "fetch">,
  code: string,
  codeVerifier: string,
): Promise<GoogleProfile> {
  const { config } = deps;
  const tokenResponse = await deps.fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      client_id: config.GOOGLE_CLIENT_ID ?? "",
      client_secret: config.GOOGLE_CLIENT_SECRET ?? "",
      code,
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: `${config.API_ORIGIN}/api/auth/google/callback`,
    }),
  });
  if (!tokenResponse.ok) throw new Error(`Google token exchange failed with HTTP ${tokenResponse.status}`);
  const token = (await tokenResponse.json()) as { access_token?: unknown };
  if (typeof token.access_token !== "string") throw new Error("Google token response has no access_token");

  const profileResponse = await deps.fetch(GOOGLE_USERINFO_URL, {
    headers: { authorization: `Bearer ${token.access_token}`, accept: "application/json" },
  });
  if (!profileResponse.ok) throw new Error(`Google userinfo failed with HTTP ${profileResponse.status}`);
  const parsed = googleProfileSchema.safeParse(await profileResponse.json());
  if (!parsed.success) throw new Error("Google userinfo response is malformed");
  if (parsed.data.email_verified === false) throw new Error("Google e-mail address is not verified");
  return {
    sub: parsed.data.sub,
    email: parsed.data.email,
    name: parsed.data.name?.trim() || parsed.data.email.split("@")[0] || "Traveller",
    picture: parsed.data.picture ?? null,
  };
}

const devLoginBodySchema = z.object({
  email: z.email(),
  name: z.string().trim().min(1).max(200).optional(),
  role: z.enum(ROLES).optional(),
});

export function authRoutes(deps: AppDeps) {
  const { config, db, sessions } = deps;
  const loginUrl = (error: string) => `${config.WEB_ORIGIN}/login?error=${encodeURIComponent(error)}`;

  async function startSession(user: UserRow, request: Request, ip: string): Promise<string> {
    const sid = await sessions.create({ userId: user.id, role: user.role, email: user.email });
    try {
      await db.insert(sessionRows).values({
        id: sid,
        userId: user.id,
        userAgent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
        ipAddress: ip.slice(0, 64),
        expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
      });
    } catch (error) {
      // The audit row is best-effort; the Redis session is the source of truth.
      console.error("[auth] could not write session audit row", error);
    }
    return sid;
  }

  const app = new Elysia({ prefix: "/api/auth" })
    .use(rbacPlugin(deps))
    .get(
      "/google",
      async ({ query, cookie, redirect }) => {
        if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) return redirect(loginUrl("oauth_not_configured"), 302);
        const state = randomToken(32);
        const codeVerifier = randomToken(48);
        cookie[OAUTH_STATE_COOKIE]!.set({
          value: encodeOAuthState({ state, codeVerifier, returnTo: safeReturnTo(query.returnTo) }),
          ...cookieOptions(config.isProduction, OAUTH_STATE_MAX_AGE_SECONDS),
        });
        const url = new URL(GOOGLE_AUTHORIZE_URL);
        url.search = new URLSearchParams({
          client_id: config.GOOGLE_CLIENT_ID,
          redirect_uri: `${config.API_ORIGIN}/api/auth/google/callback`,
          response_type: "code",
          scope: "openid email profile",
          state,
          code_challenge: await pkceChallenge(codeVerifier),
          code_challenge_method: "S256",
          prompt: "select_account",
        }).toString();
        return redirect(url.toString(), 302);
      },
      { query: z.object({ returnTo: z.string().max(512).optional() }) },
    )
    .get(
      "/google/callback",
      async ({ query, cookie, redirect, request, ip }) => {
        const stored = decodeOAuthState(cookie[OAUTH_STATE_COOKIE]?.value);
        cookie[OAUTH_STATE_COOKIE]!.set({ value: "", ...cookieOptions(config.isProduction, 0) });
        if (query.error) return redirect(loginUrl("oauth_denied"), 302);
        if (!stored || !query.state || !query.code || !constantTimeEqual(stored.state, query.state)) {
          return redirect(loginUrl("oauth_state"), 302);
        }
        let user: UserRow;
        try {
          const profile = await exchangeCodeForProfile(deps, query.code, stored.codeVerifier);
          user = await upsertUser(
            db,
            { googleId: profile.sub, email: profile.email, name: profile.name, avatarUrl: profile.picture },
            config.ADMIN_EMAILS,
          );
        } catch (error) {
          console.error("[auth] Google sign-in failed", error);
          return redirect(loginUrl("oauth_failed"), 302);
        }
        if (user.isBanned) {
          await sessions.setBanned(user.id, true);
          return redirect(loginUrl("account_banned"), 302);
        }
        const sid = await startSession(user, request, ip);
        cookie[SESSION_COOKIE]!.set({ value: sid, ...cookieOptions(config.isProduction, SESSION_MAX_AGE_SECONDS) });
        return redirect(`${config.WEB_ORIGIN}${stored.returnTo}`, 302);
      },
      {
        query: z.object({
          code: z.string().max(2048).optional(),
          state: z.string().max(512).optional(),
          error: z.string().max(200).optional(),
        }),
      },
    )
    .get("/me", async ({ viewer, cookie }): Promise<{ user: UserDTO | null }> => {
      if (!viewer) return { user: null };
      const [row] = await db.select().from(users).where(eq(users.id, viewer.userId)).limit(1);
      if (!row) {
        await sessions.destroy(viewer.sessionId, viewer.userId);
        cookie[SESSION_COOKIE]!.set({ value: "", ...cookieOptions(config.isProduction, 0) });
        return { user: null };
      }
      return { user: toUserDTO({ ...row, isBanned: row.isBanned || viewer.banned }) };
    })
    .post("/logout", async ({ viewer, cookie, status }) => {
      // Banned users may still log out, so this checks for a session rather than using { member: true }.
      if (!viewer) return status(401, apiError("unauthorized", "ไม่ได้เข้าสู่ระบบ"));
      await sessions.destroy(viewer.sessionId, viewer.userId);
      await db
        .update(sessionRows)
        .set({ revokedAt: new Date() })
        .where(eq(sessionRows.id, viewer.sessionId))
        .catch((error: unknown) => console.error("[auth] could not mark session revoked", error));
      cookie[SESSION_COOKIE]!.set({ value: "", ...cookieOptions(config.isProduction, 0) });
      return { ok: true as const };
    })
    // Local development only: answers 404 unless DEV_AUTH_BYPASS=true and NODE_ENV !== production.
    .post(
    "/dev-login",
    async ({ body, cookie, request, ip, status }) => {
      const email = body.email.toLowerCase();
      const user = await upsertUser(
        db,
        { googleId: `dev:${email}`, email, name: body.name ?? email.split("@")[0] ?? "Dev user", avatarUrl: null },
        config.ADMIN_EMAILS,
        body.role,
      );
      if (user.isBanned) return status(403, apiError("account_banned", "บัญชีนี้ถูกระงับ"));
      const sid = await startSession(user, request, ip);
      cookie[SESSION_COOKIE]!.set({ value: sid, ...cookieOptions(config.isProduction, SESSION_MAX_AGE_SECONDS) });
      return { user: toUserDTO(user) };
    },
    {
      // Runs before body validation so the route is indistinguishable from a missing one when disabled.
      transform() {
        if (!config.devAuthEnabled) throw status(404, apiError("not_found", "Not Found"));
      },
      body: devLoginBodySchema,
    },
  );

  return app;
}
