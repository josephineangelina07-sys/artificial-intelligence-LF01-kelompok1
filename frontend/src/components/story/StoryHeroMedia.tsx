"use client";

import { useState } from "react";

interface StoryHeroMediaProps {
  imageUrl: string | null;
  captionSource: string | null;
  storyTitle: string;
}

export function StoryHeroMedia({
  imageUrl,
  captionSource,
  storyTitle,
}: StoryHeroMediaProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!imageUrl || failedUrl === imageUrl) {
    return null;
  }

  return (
    <figure className="mt-6">
      <div className="aspect-[16/9] overflow-hidden rounded-card border border-line bg-bubble-agent">
        {/* Direct publisher CDN loading avoids Next.js image proxy hotlink/rate-limit failures. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={storyTitle}
          referrerPolicy="no-referrer"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          onError={() => setFailedUrl(imageUrl)}
          className="h-full w-full object-cover"
        />
      </div>
      {captionSource ? (
        <figcaption className="mt-2 font-mono text-[11px] text-ink-soft">
          Foto · {captionSource}
        </figcaption>
      ) : null}
    </figure>
  );
}
