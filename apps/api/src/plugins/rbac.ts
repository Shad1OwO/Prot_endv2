import { Elysia, status } from "elysia";
import type { AppDeps } from "../context";
import { authPlugin, type Viewer } from "./auth";

export const UNAUTHORIZED = { error: "unauthorized", message: "กรุณาเข้าสู่ระบบก่อนใช้งาน" } as const;
export const BANNED = { error: "account_banned", message: "บัญชีของคุณถูกระงับการใช้งาน" } as const;
export const FORBIDDEN = { error: "forbidden", message: "เฉพาะผู้ดูแลระบบเท่านั้น" } as const;

/**
 * Role guards as route options: `{ member: true }` / `{ admin: true }`.
 *
 * The checks run in the `transform` phase — before body/query validation — so a
 * guest always gets 401 (never a 422 that leaks the payload contract), a banned
 * member 403, and a member hitting an admin route 403.
 */
export function rbacPlugin(deps: Pick<AppDeps, "sessions">) {
  return new Elysia({ name: "rbac" }).use(authPlugin(deps)).macro({
    member: {
      transform({ viewer }) {
        if (!viewer) throw status(401, UNAUTHORIZED);
        if (viewer.banned) throw status(403, BANNED);
      },
      resolve({ viewer }) {
        // transform() above guarantees an active, non-banned viewer.
        return { user: viewer as Viewer };
      },
    },
    admin: {
      transform({ viewer }) {
        if (!viewer) throw status(401, UNAUTHORIZED);
        if (viewer.banned) throw status(403, BANNED);
        if (viewer.role !== "admin") throw status(403, FORBIDDEN);
      },
      resolve({ viewer }) {
        return { user: viewer as Viewer };
      },
    },
  });
}
