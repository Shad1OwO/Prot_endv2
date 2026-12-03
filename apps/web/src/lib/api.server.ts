import "server-only";
import { cache } from "react";
import { treaty } from "@elysiajs/eden";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { App } from "@tourism/api/app";
import type { UserDTO } from "@tourism/shared";

/** SSR → API over the internal Docker network (never hairpins through Cloudflare). */
const INTERNAL_API_ORIGIN = process.env.INTERNAL_API_ORIGIN ?? "http://api:4520";

/** Forwards the visitor's session cookie and real IP so RBAC and rate limits see the real caller. */
export async function serverApi() {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const forwarded: Record<string, string> = { cookie: cookieStore.toString() };
  const ip = headerStore.get("cf-connecting-ip");
  if (ip) forwarded["cf-connecting-ip"] = ip;
  return treaty<App>(INTERNAL_API_ORIGIN, { headers: forwarded, fetch: { cache: "no-store" } });
}

/** Deduplicated per request: the header and guarded pages share one /me call. */
export const getViewer = cache(async (): Promise<UserDTO | null> => {
  const api = await serverApi();
  const { data } = await api.api.auth.me.get();
  return data?.user ?? null;
});

/** Home totals + highlights are read by two streamed sections; one API call per request. */
export const getHomeHighlights = cache(async () => {
  const api = await serverApi();
  return api.api.v1.home.get();
});

/** Shared by generateMetadata and the page body of /places/[slug]. */
export const getPlaceDetail = cache(async (slug: string) => {
  const api = await serverApi();
  return api.api.v1.places({ ref: slug }).get();
});

/** Shared by generateMetadata and the page body of /trips/[slug] and the editor. */
export const getTripDetail = cache(async (ref: string) => {
  const api = await serverApi();
  return api.api.v1.trips({ ref }).get();
});

/** Guard for member pages (call inside a Suspense boundary). Banned users keep read access only. */
export async function requireMember(returnTo: string): Promise<UserDTO> {
  const user = await getViewer().catch(() => null);
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  return user;
}

/** Province slug → database id (forms post numeric ids; the shared constants only know slugs). */
export const getProvinceIdMap = cache(async (): Promise<Record<string, number> | null> => {
  const api = await serverApi();
  const { data } = await api.api.v1.geography.tree.get();
  if (!data) return null;
  return Object.fromEntries(data.regions.flatMap((r) => r.provinces.map((p) => [p.slug, p.id] as const)));
});
