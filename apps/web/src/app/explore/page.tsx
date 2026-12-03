import type { Metadata } from "next";
import { Suspense } from "react";
import { ExploreView } from "@/components/explore/ExploreView";
import { CardGridSkeleton } from "@/components/ui/Feedback";

export const metadata: Metadata = {
  title: "สำรวจสถานที่",
  description: "ค้นหาสถานที่เที่ยวใกล้ตัวหรือในจังหวัดที่สนใจ กรองตามหมวดหมู่ ธรรมชาติ ทะเล คาเฟ่ ร้านอาหาร และที่พัก",
};

export default function ExplorePage() {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pb-4 pt-8">
        <h1 className="text-3xl font-bold sm:text-4xl">สำรวจสถานที่</h1>
        <p className="mt-2 max-w-2xl text-muted">หาที่เที่ยวใกล้ตัว หรือเลือกจังหวัดที่อยากไป แล้วกรองตามสไตล์การเที่ยวของคุณ</p>
      </div>
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 pt-20">
            <CardGridSkeleton />
          </div>
        }
      >
        <ExploreView />
      </Suspense>
    </>
  );
}
