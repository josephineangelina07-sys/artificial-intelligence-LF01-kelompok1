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
import { getTopicTheme } from "@/lib/topicTheme";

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
    strokeWidth: 1.7,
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
  const theme = getTopicTheme(topicSlug);

  return (
    <div
      className={`relative overflow-hidden ring-1 ring-inset ring-black/8 ${aspectClass} ${className}`}
      style={{ backgroundColor: theme.badgeBg }}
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
          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[var(--ease-expo-out)] motion-safe:group-hover:scale-[1.04]"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center"
          style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
        >
          <TopicPlateIcon slug={topicSlug} size={compact ? 22 : 30} />
          {!compact ? (
            <span className="text-xs font-semibold tracking-tight">
              {topicName}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
