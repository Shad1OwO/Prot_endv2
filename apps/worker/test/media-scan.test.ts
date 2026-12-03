import { describe, expect, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@tourism/db/schema";
import { mediaAssets, type Database } from "@tourism/db";
import { ClamdError, type ScanVerdict } from "../src/lib/clamav";
import type { ResultStore } from "../src/lib/redis";
import type { WorkerStorage } from "../src/lib/r2-worker";
import type { WorkerMetrics } from "../src/lib/telemetry";
import { processMediaScan } from "../src/processors/media-scan";

const MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function mediaRow(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    id: MEDIA_ID,
    uploaderUserId: "66666666-6666-4666-8666-666666666666",
    entityType: "trip",
    entityId: null,
    quarantineKey: `quarantine/${MEDIA_ID}.jpg`,
    mimeType: "image/jpeg",
    sizeBytes: 8,
    scanStatus: "scanning",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
  return Object.keys(getTableColumns(mediaAssets)).map((k) => (k in values ? values[k] : null));
}

function setup(opts: { row?: unknown[]; object?: Uint8Array | null; verdict?: ScanVerdict | Error; bypass?: boolean }) {
  const queries: { sql: string; params: unknown[] }[] = [];
  const client = {
    options: { parsers: {}, serializers: {} },
    unsafe(sql: string, params: unknown[] = []) {
      queries.push({ sql, params });
      const values = sql.startsWith('select') && sql.includes('from "media_assets"') && opts.row ? [opts.row] : [];
      const objects = Promise.resolve([]);
      return { then: objects.then.bind(objects), values: () => Promise.resolve(values) };
    },
    begin: <T,>(fn: (c: unknown) => Promise<T>) => fn(client),
  };
  const db = drizzle(client as never, { schema }) as unknown as Database;
  const storageCalls: string[] = [];
  const storage: WorkerStorage = {
    configured: true,
    read: async (key) => {
      storageCalls.push(`read ${key}`);
      return opts.object === undefined ? JPEG : opts.object;
    },
    promote: async (from, to, type) => void storageCalls.push(`promote ${from} -> ${to} (${type})`),
    remove: async (key) => void storageCalls.push(`remove ${key}`),
    publicUrl: (key) => `https://media.example.com/${key}`,
  };
  let scans = 0;
  const cache: ResultStore = { setEx: async () => {}, del: async () => 0, scanKeys: async () => [] };
  const outcomes: string[] = [];
  const metrics: WorkerMetrics = {
    mediaScanCompleted: (r) => void outcomes.push(r),
    mediaScanFailed: () => {},
    aiPlanGenerated: () => {},
    setQueueWaiting: () => {},
    setClamavUp: () => {},
    shutdown: async () => {},
  };
  const deps = {
    db,
    storage,
    cache,
    metrics,
    clamavBypass: opts.bypass ?? false,
    scan: async () => {
      scans++;
      if (opts.verdict instanceof Error) throw opts.verdict;
      return opts.verdict ?? ({ status: "clean" } as const);
    },
  };
  return { deps, queries, storageCalls, outcomes, scans: () => scans };
}

describe("media-scan processor", () => {
  test("clean: promoted from quarantine/ to public/{entity}/ and marked clean with a public URL", async () => {
    const t = setup({ row: mediaRow() });
    expect(await processMediaScan(t.deps, { mediaId: MEDIA_ID })).toBe("clean");
    expect(t.storageCalls).toContain(`promote quarantine/${MEDIA_ID}.jpg -> public/trip/${MEDIA_ID}.jpg (image/jpeg)`);
    const update = t.queries.find((q) => q.sql.startsWith('update "media_assets"'))!;
    expect(update.params).toContain("clean");
    expect(update.params).toContain(`https://media.example.com/public/trip/${MEDIA_ID}.jpg`);
    expect(t.scans()).toBe(1);
  });

  test("infected: rejected, quarantine object deleted, never promoted", async () => {
    const t = setup({ row: mediaRow(), verdict: { status: "infected", signature: "Eicar-Test-Signature" } });
    expect(await processMediaScan(t.deps, { mediaId: MEDIA_ID })).toBe("infected");
    expect(t.storageCalls.some((c) => c.startsWith("promote"))).toBe(false);
    expect(t.storageCalls).toContain(`remove quarantine/${MEDIA_ID}.jpg`);
    expect(t.queries.find((q) => q.sql.startsWith('update "media_assets"'))!.params).toContain("rejected");
  });

  test("a PNG renamed to .jpg is rejected before scanning", async () => {
    const t = setup({ row: mediaRow(), object: PNG });
    expect(await processMediaScan(t.deps, { mediaId: MEDIA_ID })).toBe("invalid");
    expect(t.scans()).toBe(0);
  });

  test("upload never arrived", async () => {
    const t = setup({ row: mediaRow(), object: null });
    expect(await processMediaScan(t.deps, { mediaId: MEDIA_ID })).toBe("missing");
  });

  test("clamd unreachable throws so BullMQ retries with backoff", async () => {
    const t = setup({ row: mediaRow(), verdict: new ClamdError("clamd connection failed") });
    await expect(processMediaScan(t.deps, { mediaId: MEDIA_ID })).rejects.toBeInstanceOf(ClamdError);
    expect(t.storageCalls.some((c) => c.startsWith("promote"))).toBe(false);
  });

  test("already-processed media is skipped (idempotent retries)", async () => {
    const t = setup({ row: mediaRow({ scanStatus: "clean" }) });
    expect(await processMediaScan(t.deps, { mediaId: MEDIA_ID })).toBe("skipped");
    expect(t.storageCalls).toHaveLength(0);
  });

  test("CLAMAV_BYPASS_DEV skips clamd but still checks magic bytes", async () => {
    const t = setup({ row: mediaRow(), bypass: true });
    expect(await processMediaScan(t.deps, { mediaId: MEDIA_ID })).toBe("clean");
    expect(t.scans()).toBe(0);
  });
});
