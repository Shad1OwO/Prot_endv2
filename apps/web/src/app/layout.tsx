import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Anuphan, IBM_Plex_Sans_Thai } from "next/font/google";
import { MobileNav, MobileNavFallback } from "@/components/layout/NavLinks";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { THAILAND_MAP_ATTRIBUTION } from "@tourism/shared/map";
import "./globals.css";

const anuphan = Anuphan({
  variable: "--font-anuphan",
  subsets: ["thai", "latin"],
  display: "swap",
});

const plexThai = IBM_Plex_Sans_Thai({
  variable: "--font-plex-thai",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  // Absolute base for Open Graph / canonical URLs; baked in from the NEXT_PUBLIC_WEB_ORIGIN build arg.
  metadataBase: new URL(process.env.NEXT_PUBLIC_WEB_ORIGIN ?? "http://localhost:3000"),
  title: {
    default: "เที่ยวกัน — ทริปจริงจากชุมชนนักเที่ยวไทย",
    template: "%s | เที่ยวกัน",
  },
  description:
    "สำรวจสถานที่เที่ยวทั้ง 77 จังหวัด ดูทริปจริงพร้อมงบที่ใช้จริงจากชุมชน คัดลอกไปปรับใช้ได้ในคลิกเดียว และวางแผนทริปด้วย AI",
};

export const viewport: Viewport = {
  themeColor: "#F2F5F3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${anuphan.variable} ${plexThai.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
        >
          ข้ามไปยังเนื้อหา
        </a>
        <SiteHeader />
        <main id="main" className="flex-1 pb-24 lg:pb-12">
          {children}
        </main>
        <footer className="border-t border-line pb-24 pt-8 text-sm text-muted lg:pb-8">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 sm:flex-row sm:justify-between">
            <p>เที่ยวกัน — ข้อมูลสถานที่และงบประมาณจากชุมชนนักเดินทาง</p>
            <p className="text-xs">{THAILAND_MAP_ATTRIBUTION}</p>
          </div>
        </footer>
        <Suspense fallback={<MobileNavFallback />}>
          <MobileNav />
        </Suspense>
      </body>
    </html>
  );
}
