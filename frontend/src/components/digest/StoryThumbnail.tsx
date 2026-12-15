"use client";

import { useState } from "react";
import {
  Car,
  Cpu,
  Globe2,
  Landmark,
  Newspaper,
  Sparkles,
  TrendingUp,
  Trophy,
  Utensils,
} from "lucide-react";
import type { TopicSlug } from "@/lib/api";

interface StoryThumbnailProps {
  imageUrl: string | null;
  /** Null for a Custom Topic, which gets the generic icon. */
  topicSlug: TopicSlug | null;
  topicName: string;
  aspectClass?: string;
  priority?: boolean;
  compact?: boolean;
  className?: string;
}

function TopicPlateIcon({
  slug,
  size,
}: {
  slug: TopicSlug | null;
  size: number;
}) {
  const props = {
    size,
    strokeWidth: 1.4,
    className: "text-ink-soft/75",
    "aria-hidden": true as const,
  };

  switch (slug) {
    case "nasional":
      return <Landmark {...props} />;
    case "ekonomi":
      return <TrendingUp {...props} />;
    case "teknologi":
      return <Cpu {...props} />;
    case "internasional":
      return <Globe2 {...props} />;
    case "olahraga":
      return <Trophy {...props} />;
    case "hiburan":
      return <Sparkles {...props} />;
    case "gaya-hidup":
      return <Utensils {...props} />;
    case "otomotif":
      return <Car {...props} />;
    default:
      return <Newspaper {...props} />;
  }
}

export function StoryThumbnail({
  imageUrl,
  topicSlug,
  topicName,
  aspectClass = "aspect-[16/10]",
  priority = false,
  compact = false,
  className = "",
}: StoryThumbnailProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(imageUrl) && failedUrl !== imageUrl;

  return (
    <div
      className={`relative overflow-hidden bg-bubble-agent ${aspectClass} ${className}`}
    >
      {showImage && imageUrl ? (
        // Direct publisher CDN loading avoids Next.js image proxy hotlink/rate-limit failures.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          onError={() => setFailedUrl(imageUrl)}
          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-bubble-agent p-3 text-center">
          <TopicPlateIcon slug={topicSlug} size={compact ? 20 : 28} />
          {!compact ? (
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              {topicName}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
