/**
 * Hosts next/image may optimise (mirrors images.remotePatterns in next.config.ts).
 * Anything else falls back to the category cover so a bad URL never crashes a page.
 */
const R2_ORIGIN = (() => {
  const raw = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

const ALLOWED_ORIGINS = new Set(
  ["https://upload.wikimedia.org", "https://thumb.wikimedia.org", R2_ORIGIN].filter((o): o is string => Boolean(o)),
);

export function isDisplayableImage(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    return ALLOWED_ORIGINS.has(new URL(url).origin);
  } catch {
    return false;
  }
}
