"use client";
import { useState, type SubmitEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { API_ORIGIN, browserApi, errorMessage } from "@/lib/api.client";

const ERROR_MESSAGES: Record<string, string> = {
  oauth_not_configured: "ระบบยังไม่ได้ตั้งค่าการเข้าสู่ระบบด้วย Google กรุณาติดต่อผู้ดูแล",
  oauth_denied: "คุณยกเลิกการเข้าสู่ระบบกับ Google",
  oauth_state: "เซสชันการเข้าสู่ระบบหมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่",
  oauth_failed: "ไม่สามารถยืนยันตัวตนกับ Google ได้ กรุณาลองใหม่อีกครั้ง",
  account_banned: "บัญชีนี้ถูกระงับการใช้งาน หากคิดว่าเป็นความผิดพลาดกรุณาติดต่อผู้ดูแล",
};

/** Same rule as the API's safeReturnTo: local paths only. */
function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\") || /[\r\n]/.test(value)) return "/";
  return value;
}

/** Shown only in development builds; the API also refuses /dev-login unless DEV_AUTH_BYPASS is on outside production. */
const SHOW_DEV_LOGIN = process.env.NODE_ENV !== "production";

export function LoginPanel() {
  const params = useSearchParams();
  const router = useRouter();
  const returnTo = safeReturnTo(params.get("returnTo"));
  const errorCode = params.get("error");
  const errorText = errorCode ? (ERROR_MESSAGES[errorCode] ?? "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง") : null;
  const googleHref = `${API_ORIGIN}/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <div className="space-y-6">
      {errorText ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          {errorText}
        </p>
      ) : null}
      <a
        href={googleHref}
        className="flex h-12 w-full items-center justify-center gap-3 rounded-full border border-ink bg-surface font-medium hover:bg-mist"
      >
        <svg viewBox="0 0 48 48" aria-hidden className="size-5">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        เข้าสู่ระบบด้วย Google
      </a>
      <p className="text-center text-xs text-muted">เราใช้เพียงชื่อ อีเมล และรูปโปรไฟล์ เพื่อแสดงเป็นผู้เขียนทริปของคุณ</p>
      {SHOW_DEV_LOGIN ? <DevLogin returnTo={returnTo} onDone={(to) => { router.push(to); router.refresh(); }} /> : null}
    </div>
  );
}

function DevLogin({ returnTo, onDone }: { returnTo: string; onDone: (to: string) => void }) {
  const [email, setEmail] = useState("member@example.com");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: apiError } = await browserApi.api.auth["dev-login"].post({ email, role });
    setBusy(false);
    if (apiError) {
      setError(errorMessage(apiError, "DEV_AUTH_BYPASS ไม่ได้เปิดใช้งานบน API"));
      return;
    }
    onDone(returnTo);
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-dashed border-line p-4">
      <p className="text-sm font-medium">เข้าสู่ระบบสำหรับนักพัฒนา (เฉพาะ development)</p>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">อีเมล</span>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-10 w-full rounded-xl border border-line bg-surface px-3"
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">บทบาท</span>
        <select value={role} onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "member")} className="h-10 w-full rounded-xl border border-line bg-surface px-2">
          <option value="member">สมาชิก</option>
          <option value="admin">ผู้ดูแล</option>
        </select>
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
        เข้าสู่ระบบ (dev)
      </button>
    </form>
  );
}
