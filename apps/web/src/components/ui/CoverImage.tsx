import Image from "next/image";
import type { PlaceCategory, RegionCode } from "@tourism/shared";
import { isDisplayableImage } from "@/lib/images";
import { cn } from "@/lib/cn";
import { CategoryCover } from "./CategoryCover";

export function CoverImage({
  url,
  alt,
  category,
  regionCode,
  sizes,
  className,
  priority = false,
}: {
  url: string | null;
  alt: string;
  category: PlaceCategory;
  regionCode: RegionCode;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  if (!isDisplayableImage(url)) return <CategoryCover category={category} regionCode={regionCode} className={className} />;
  return (
    <div className={cn("relative overflow-hidden bg-mist-deep", className)}>
      <Image src={url} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
    </div>
  );
}
