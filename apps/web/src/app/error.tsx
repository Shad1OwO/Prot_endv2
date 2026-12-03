"use client";
import { useEffect } from "react";

export default function RouteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">เกิดข้อผิดพลาดบางอย่าง</h1>
      <p className="mt-2 text-muted">ระบบไม่สามารถแสดงหน้านี้ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง</p>
      {error.digest ? <p className="mt-2 text-xs text-muted">รหัสอ้างอิง {error.digest}</p> : null}
      <button type="button" onClick={() => retry()} className="mt-6 rounded-full bg-ink px-5 py-2.5 font-medium text-white">
        ลองอีกครั้ง
      </button>
    </div>
  );
}
