import type { Quota } from "./api/types.ts";

export const QUOTA_SYNC_EVENT = "newsbit:quota-sync";

/** Tells other mounted quota displays (e.g. chat's badge) about a fresh Quota. */
export function broadcastQuota(quota: Quota): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<Quota>(QUOTA_SYNC_EVENT, { detail: quota }),
  );
}
