"use client";
import { useId, useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { browserApi, errorMessage } from "@/lib/api.client";
import { cn } from "@/lib/cn";

type Action =
  | { kind: "unpublish-trip"; tripId: string }
  | { kind: "delete-trip"; tripId: string }
  | { kind: "ban-user"; userId: string }
  | { kind: "unban-user"; userId: string };

const COPY: Record<Action["kind"], { button: string; confirm: string; danger: boolean; needsReason: boolean }> = {
  "unpublish-trip": { button: "ซ่อนจากสาธารณะ", confirm: "ยืนยันซ่อน", danger: false, needsReason: true },
  "delete-trip": { button: "ลบทริป", confirm: "ยืนยันลบถาวร", danger: true, needsReason: true },
  "ban-user": { button: "ระงับบัญชี", confirm: "ยืนยันระงับ", danger: true, needsReason: true },
  "unban-user": { button: "ยกเลิกการระงับ", confirm: "ยืนยันยกเลิก", danger: false, needsReason: false },
};

/** Moderation action that asks for a reason (stored in the admin audit log) before running. */
export function ReasonAction({ action }: { action: Action }) {
  const router = useRouter();
  const id = useId();
  const copy = COPY[action.kind];
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (copy.needsReason && reason.trim().length < 3) return setError("กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร");
    setBusy(true);
    setError(null);
    const r = reason.trim();
    let result: { error: unknown };
    switch (action.kind) {
      case "unpublish-trip":
        result = await browserApi.api.v1.admin.trips({ id: action.tripId }).unpublish.post({ reason: r });
        break;
      case "delete-trip":
        result = await browserApi.api.v1.admin.trips({ id: action.tripId }).delete({ reason: r });
        break;
      case "ban-user":
        result = await browserApi.api.v1.admin.users({ id: action.userId }).ban.post({ banned: true, reason: r });
        break;
      case "unban-user":
        result = await browserApi.api.v1.admin.users({ id: action.userId }).ban.post({ banned: false, reason: r || undefined });
        break;
    }
    setBusy(false);
    if (result.error) return setError(errorMessage(result.error, "ดำเนินการไม่สำเร็จ"));
    setOpen(false);
    setReason("");
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "rounded-full border px-3 py-1.5 text-xs font-medium",
          copy.danger ? "border-danger/40 text-danger hover:bg-danger-soft" : "border-line hover:bg-mist",
        )}
      >
        {copy.button}
      </button>
    );
  }

  return (
    <form onSubmit={run} className="flex w-full max-w-xs flex-col gap-1.5">
      <label htmlFor={id} className="text-xs text-muted">
        {copy.needsReason ? "เหตุผล (บันทึกใน audit log)" : "หมายเหตุ (ไม่บังคับ)"}
      </label>
      <input id={id} autoFocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2 text-xs" />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className={cn("flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60", copy.danger ? "bg-danger" : "bg-ink")}
        >
          {busy ? <LoaderCircle aria-hidden className="size-3.5 animate-spin" /> : null}
          {copy.confirm}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full px-2 py-1.5 text-xs text-muted hover:bg-mist">
          ยกเลิก
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** Promote/demote; the API refuses to demote the last active admin (409 last_admin). */
export function RoleToggle({ userId, role, isSelf }: { userId: string; role: "member" | "admin"; isSelf: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = role === "admin" ? "member" : "admin";

  async function toggle() {
    setBusy(true);
    setError(null);
    const { error: apiError } = await browserApi.api.v1.admin.users({ id: userId }).role.post({ role: next });
    setBusy(false);
    if (apiError) return setError(errorMessage(apiError, "เปลี่ยนบทบาทไม่สำเร็จ"));
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" disabled={busy} onClick={toggle} className="flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:bg-mist disabled:opacity-60">
        {busy ? <LoaderCircle aria-hidden className="size-3.5 animate-spin" /> : null}
        {next === "admin" ? "ตั้งเป็นผู้ดูแล" : isSelf ? "สละสิทธิ์ผู้ดูแล" : "ลดเป็นสมาชิก"}
      </button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
