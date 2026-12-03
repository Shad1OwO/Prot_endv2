"use client";
import { treaty } from "@elysiajs/eden";
import type { App } from "@tourism/api/app";

/** Browser → API on the public origin; the HttpOnly session cookie rides along. */
export const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:4520";

export const browserApi = treaty<App>(API_ORIGIN, { fetch: { credentials: "include" } });

/** Thai message from an Eden error value (ApiErrorBody from the API). */
export function errorMessage(error: unknown, fallback = "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง"): string {
  if (error && typeof error === "object" && "value" in error) {
    const value = (error as { value: unknown }).value;
    if (value && typeof value === "object" && "message" in value && typeof value.message === "string") return value.message;
  }
  return fallback;
}
