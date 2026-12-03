import { NextResponse, type NextRequest } from "next/server";

/** Must match SESSION_COOKIE in apps/api/src/services/sessions.ts. */
const SESSION_COOKIE = "tourism_sid";

/**
 * Fast path for member-only pages: no session cookie means no chance of being signed in,
 * so send the visitor to /login before rendering. The real check (valid session, ban,
 * role) still happens in the API and in each page's guard.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("returnTo", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/my-trips/:path*", "/places/new", "/admin/:path*"],
};
