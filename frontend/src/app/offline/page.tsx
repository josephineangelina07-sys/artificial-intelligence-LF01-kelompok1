import type { Metadata } from "next";
import { OfflineNotice } from "@/components/offline/OfflineNotice";

export const metadata: Metadata = {
  title: "Kamu sedang offline — NewsBit",
  robots: { index: false, follow: false },
};

/**
 * Static page that the service worker (public/sw.js) pre-caches and serves
 * when a page navigation fails on the network. It fetches no data and reads
 * no auth state, so the cached HTML renders on its own.
 */
export default function OfflinePage() {
  return <OfflineNotice />;
}
