import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Feedback";
import { getViewer } from "@/lib/api.server";
import { AiPlanner } from "./AiPlanner";

export const metadata: Metadata = {
  title: "วางแผนเที่ยวด้วย AI",
  description: "ให้ผู้ช่วยจัดเส้นทางรายวัน เลือกที่พัก และประเมินงบจากข้อมูลสถานที่จริงและทริปของชุมชน",
};

async function PlannerWithViewer() {
  const viewer = await getViewer().catch(() => null);
  return <AiPlanner signedIn={viewer !== null && !viewer.isBanned} />;
}

export default function AiPlannerPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8">
      <h1 className="text-3xl font-bold sm:text-4xl">วางแผนเที่ยวด้วย AI</h1>
      <p className="mb-8 mt-2 max-w-2xl text-muted">เลือกจังหวัด จำนวนวัน และสไตล์ ผู้ช่วยจะร่างแผนจากสถานที่ที่ชุมชนตรวจสอบแล้ว พร้อมงบที่สมเหตุสมผล</p>
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <PlannerWithViewer />
      </Suspense>
    </div>
  );
}
