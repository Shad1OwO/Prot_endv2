import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { getProvinceIdMap, requireMember } from "@/lib/api.server";
import { PlaceProposalForm } from "./PlaceProposalForm";

export const metadata: Metadata = { title: "เสนอสถานที่ใหม่", robots: { index: false } };

async function ProposalGate() {
  const user = await requireMember("/places/new");
  if (user.isBanned) return <ErrorPanel message="บัญชีของคุณถูกระงับ จึงไม่สามารถเสนอสถานที่ใหม่ได้" />;
  const provinceIds = await getProvinceIdMap();
  if (!provinceIds) return <ErrorPanel message="ไม่สามารถโหลดรายชื่อจังหวัดได้ กรุณาลองใหม่อีกครั้ง" />;
  return <PlaceProposalForm provinceIds={provinceIds} />;
}

export default function NewPlacePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl font-bold">เสนอสถานที่ใหม่</h1>
      <p className="mb-8 mt-2 text-muted">รู้จักที่เที่ยว ร้าน หรือที่พักดี ๆ ที่ยังไม่มีในระบบ? ส่งให้เราตรวจสอบแล้วแชร์ต่อให้ทุกคน</p>
      <Suspense fallback={<Skeleton className="h-[40rem]" />}>
        <ProposalGate />
      </Suspense>
    </div>
  );
}
