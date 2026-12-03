import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="tabular font-display text-6xl font-bold text-line">404</p>
      <h1 className="mt-4 text-2xl font-semibold">ไม่พบหน้าที่คุณกำลังมองหา</h1>
      <p className="mt-2 text-muted">ลิงก์อาจไม่ถูกต้อง หรือเนื้อหานี้ถูกย้าย ซ่อน หรือลบไปแล้ว</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/" className="rounded-full bg-ink px-5 py-2.5 font-medium text-white">
          กลับหน้าแรก
        </Link>
        <Link href="/explore" className="rounded-full border border-ink px-5 py-2.5 font-medium">
          สำรวจสถานที่
        </Link>
      </div>
    </div>
  );
}
