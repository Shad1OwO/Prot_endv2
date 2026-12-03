import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Feedback";
import { LoginPanel } from "./LoginPanel";

export const metadata: Metadata = { title: "เข้าสู่ระบบ", robots: { index: false } };

export default function LoginPage() {
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 md:grid-cols-2 md:items-center md:py-20">
      <div>
        <h1 className="text-4xl font-bold leading-tight">
          เก็บทริปของคุณ
          <br />
          แล้วแชร์งบจริงให้คนอื่น
        </h1>
        <ul className="mt-6 space-y-3 text-muted">
          <li>คัดลอกทริปจากชุมชนไปปรับเป็นแผนของคุณเอง</li>
          <li>บันทึกแผนจาก AI ไว้ใน &ldquo;ทริปของฉัน&rdquo;</li>
          <li>เสนอสถานที่ใหม่ที่คนอื่นยังไม่รู้จัก</li>
        </ul>
      </div>
      <div className="rounded-panel border border-line bg-surface p-6 sm:p-8">
        <Suspense fallback={<Skeleton className="h-12" />}>
          <LoginPanel />
        </Suspense>
      </div>
    </div>
  );
}
