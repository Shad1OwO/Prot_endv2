// Client-only: rendered inside client forms (takes a callback prop).
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, LoaderCircle, ShieldCheck, Trash2 } from "lucide-react";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  type AllowedImageMime,
  type MediaEntityType,
  type UploadStatusDTO,
} from "@tourism/shared";
import { browserApi, errorMessage } from "@/lib/api.client";
import { cn } from "@/lib/cn";

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 60000;

export type UploadPhase = "uploading" | "scanning" | "clean" | "rejected" | "timeout" | "error";

export interface UploadedMedia {
  mediaId: string;
  phase: Extract<UploadPhase, "scanning" | "clean" | "timeout">;
  publicUrl: string | null;
}

interface Entry {
  key: string;
  previewUrl: string;
  fileName: string;
  phase: UploadPhase;
  progress: number;
  mediaId: string | null;
  publicUrl: string | null;
  message: string | null;
}

function isAllowedMime(type: string): type is AllowedImageMime {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(type);
}

/** PUT with upload progress (fetch has no upload progress events). */
function putWithProgress(url: string, file: File, headers: Record<string, string>, onProgress: (pct: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`R2 upload failed with HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("network error during upload"));
    xhr.onabort = () => reject(new DOMException("aborted", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(t);
        reject(new DOMException("aborted", "AbortError"));
      },
      { once: true },
    );
  });

/**
 * Direct-to-R2 uploader. The browser shows a local preview immediately, PUTs the file
 * to a short-lived presigned URL (quarantine/ prefix), then polls the API every 2 s
 * (max 60 s) while the worker streams it through ClamAV. Only "clean" files are ever
 * served publicly; the parent receives media ids to attach on submit.
 */
export function R2ImageUploader({
  entityType,
  entityId,
  max = 1,
  label = "รูปภาพ",
  onChange,
}: {
  entityType: MediaEntityType;
  entityId?: string;
  max?: number;
  label?: string;
  onChange: (media: UploadedMedia[]) => void;
}) {
  const inputId = useId();
  const [entries, setEntries] = useState<Entry[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const previews = useRef(new Set<string>());
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const ready: UploadedMedia[] = [];
    for (const e of entries) {
      if (e.mediaId && (e.phase === "clean" || e.phase === "scanning" || e.phase === "timeout")) {
        ready.push({ mediaId: e.mediaId, phase: e.phase, publicUrl: e.publicUrl });
      }
    }
    onChangeRef.current(ready);
  }, [entries]);

  useEffect(() => {
    const ctrls = controllers.current;
    const urls = previews.current;
    return () => {
      for (const c of ctrls.values()) c.abort();
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, []);

  function patch(key: string, update: Partial<Entry>) {
    setEntries((list) => list.map((e) => (e.key === key ? { ...e, ...update } : e)));
  }

  async function run(entry: Entry, file: File & { type: AllowedImageMime }) {
    const controller = new AbortController();
    controllers.current.set(entry.key, controller);
    const { signal } = controller;
    try {
      const presign = await browserApi.api.v1.uploads.presign.post(
        { entityType, entityId, fileName: file.name, mimeType: file.type, sizeBytes: file.size },
        { fetch: { signal } },
      );
      if (presign.error || !presign.data) {
        patch(entry.key, { phase: "error", message: errorMessage(presign.error, "ขอสิทธิ์อัปโหลดไม่สำเร็จ") });
        return;
      }
      const { mediaId, uploadUrl, requiredHeaders } = presign.data;
      patch(entry.key, { mediaId });
      await putWithProgress(uploadUrl, file, requiredHeaders, (progress) => patch(entry.key, { progress }), signal);

      patch(entry.key, { phase: "scanning", progress: 100 });
      const completed = await browserApi.api.v1.uploads({ mediaId }).complete.post(undefined, { fetch: { signal } });
      if (completed.error) {
        patch(entry.key, { phase: "error", message: errorMessage(completed.error, "แจ้งระบบสแกนไม่สำเร็จ") });
        return;
      }
      let status: UploadStatusDTO = completed.data;
      const deadline = Date.now() + POLL_TIMEOUT_MS;
      while (status.scanStatus === "scanning" || status.scanStatus === "pending_upload") {
        if (Date.now() >= deadline) {
          patch(entry.key, { phase: "timeout", message: "การสแกนใช้เวลานานกว่าปกติ ระบบจะตรวจต่อในเบื้องหลังและแสดงรูปเมื่อผ่านการตรวจ" });
          return;
        }
        await sleep(POLL_INTERVAL_MS, signal);
        const polled = await browserApi.api.v1.uploads({ mediaId }).status.get({ fetch: { signal } });
        if (polled.error || !polled.data) continue;
        status = polled.data;
      }
      if (status.scanStatus === "clean") patch(entry.key, { phase: "clean", publicUrl: status.publicUrl, message: null });
      else patch(entry.key, { phase: "rejected", message: status.rejectionReason });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      patch(entry.key, { phase: "error", message: "อัปโหลดไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่" });
    } finally {
      controllers.current.delete(entry.key);
    }
  }

  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const room = max - entries.filter((e) => e.phase !== "rejected" && e.phase !== "error").length;
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);
      previews.current.add(previewUrl);
      const base: Entry = { key, previewUrl, fileName: file.name, phase: "uploading", progress: 0, mediaId: null, publicUrl: null, message: null };
      if (!isAllowedMime(file.type)) {
        setEntries((list) => [...list, { ...base, phase: "error", message: "รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP" }]);
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setEntries((list) => [...list, { ...base, phase: "error", message: "ไฟล์ต้องมีขนาดไม่เกิน 8 MB" }]);
        continue;
      }
      setEntries((list) => [...list, base]);
      void run(base, file as File & { type: AllowedImageMime });
    }
  }

  function remove(key: string) {
    controllers.current.get(key)?.abort();
    setEntries((list) => {
      const target = list.find((e) => e.key === key);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previews.current.delete(target.previewUrl);
      }
      return list.filter((e) => e.key !== key);
    });
  }

  const activeCount = entries.filter((e) => e.phase !== "rejected" && e.phase !== "error").length;

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {entries.map((e) => (
          <li key={e.key} className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="relative aspect-[4/3] bg-mist-deep">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview, never optimisable */}
              <img src={e.previewUrl} alt={`ตัวอย่าง ${e.fileName}`} className={cn("size-full object-cover", (e.phase === "rejected" || e.phase === "error") && "opacity-40 grayscale")} />
              <button
                type="button"
                onClick={() => remove(e.key)}
                className="absolute right-2 top-2 rounded-full bg-surface/90 p-1.5 text-ink hover:bg-surface"
                aria-label={`ลบ ${e.fileName}`}
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </div>
            <div className="p-2.5 text-xs" aria-live="polite">
              {e.phase === "uploading" ? (
                <>
                  <p className="flex items-center gap-1.5">
                    <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
                    กำลังอัปโหลด... <span className="tabular">{e.progress}%</span>
                  </p>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-mist-deep" role="progressbar" aria-valuenow={e.progress} aria-valuemin={0} aria-valuemax={100} aria-label="ความคืบหน้าการอัปโหลด">
                    <div className="h-full bg-ink transition-[width]" style={{ width: `${e.progress}%` }} />
                  </div>
                </>
              ) : null}
              {e.phase === "scanning" ? (
                <p className="flex items-center gap-1.5">
                  <ShieldCheck aria-hidden className="size-3.5 animate-pulse" />
                  กำลังสแกนความปลอดภัย...
                </p>
              ) : null}
              {e.phase === "clean" ? <p className="font-medium text-ok">✅ ปลอดภัย พร้อมแสดงผล</p> : null}
              {e.phase === "rejected" ? (
                <p className="font-medium text-danger">
                  ❌ ไฟล์ไม่ผ่านการตรวจสอบ
                  {e.message ? <span className="block font-normal">{e.message}</span> : null}
                </p>
              ) : null}
              {e.phase === "timeout" || e.phase === "error" ? (
                <p className={e.phase === "error" ? "text-danger" : "text-marigold-deep"}>{e.message}</p>
              ) : null}
            </div>
          </li>
        ))}
        {activeCount < max ? (
          <li>
            <label
              htmlFor={inputId}
              className="flex aspect-[4/3] h-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-ink/30 bg-surface text-center text-sm text-muted hover:border-ink hover:text-ink"
            >
              <ImagePlus aria-hidden className="size-6" />
              เลือกรูป
              <span className="text-xs">JPG, PNG, WebP ไม่เกิน 8 MB</span>
            </label>
            <input
              id={inputId}
              type="file"
              accept={ALLOWED_IMAGE_MIME_TYPES.join(",")}
              multiple={max > 1}
              onChange={onFiles}
              className="sr-only"
            />
          </li>
        ) : null}
      </ul>
    </div>
  );
}
