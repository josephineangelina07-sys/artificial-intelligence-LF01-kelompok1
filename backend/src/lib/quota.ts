import type { PrismaClient } from "../generated/prisma/client.js";
import {
  getNextWibMidnightIso,
  getWibDateString,
  WIB_OFFSET_MS,
} from "./wib.js";

export { getNextWibMidnightIso, getWibDateString, WIB_OFFSET_MS };

export const DEFAULT_DAILY_QUOTA_LIMIT = 15;

export interface QuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string;
}

export function parseDailyQuotaLimit(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_DAILY_QUOTA_LIMIT;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid DAILY_QUOTA_LIMIT environment variable: ${raw}`);
  }

  return parsed;
}

export function buildQuotaStatus(
  used: number,
  limit: number,
  now: Date,
): QuotaStatus {
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsAt: getNextWibMidnightIso(now),
  };
}

export async function getUserQuotaStatus(
  prisma: PrismaClient,
  userId: string,
  dailyQuotaLimit: number,
  now: Date,
): Promise<QuotaStatus> {
  const dateWib = getWibDateString(now);
  const dailyQuota = await prisma.dailyQuota.findUnique({
    where: {
      userId_dateWib: {
        userId,
        dateWib,
      },
    },
    select: { usedCount: true },
  });

  return buildQuotaStatus(dailyQuota?.usedCount ?? 0, dailyQuotaLimit, now);
}
