import { randomUUID } from "node:crypto";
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

export type ReserveDailyQuotaResult =
  | { reserved: true; dateWib: string; usedCount: number }
  | { reserved: false; dateWib: string; quota: QuotaStatus };

export async function reserveDailyQuota(
  prisma: PrismaClient,
  userId: string,
  dailyQuotaLimit: number,
  now: Date,
): Promise<ReserveDailyQuotaResult> {
  const dateWib = getWibDateString(now);

  if (dailyQuotaLimit <= 0) {
    const existing = await prisma.dailyQuota.findUnique({
      where: { userId_dateWib: { userId, dateWib } },
      select: { usedCount: true },
    });
    return {
      reserved: false,
      dateWib,
      quota: buildQuotaStatus(existing?.usedCount ?? 0, dailyQuotaLimit, now),
    };
  }

  const rows = await prisma.$queryRaw<Array<{ usedCount: number }>>`
    INSERT INTO "DailyQuota" ("id", "userId", "dateWib", "usedCount", "updatedAt")
    VALUES (${randomUUID()}, ${userId}::uuid, ${dateWib}, 1, NOW())
    ON CONFLICT ("userId", "dateWib")
    DO UPDATE SET
      "usedCount" = "DailyQuota"."usedCount" + 1,
      "updatedAt" = NOW()
    WHERE "DailyQuota"."usedCount" < ${dailyQuotaLimit}
    RETURNING "usedCount"
  `;

  const reservedRow = rows[0];
  if (reservedRow) {
    return {
      reserved: true,
      dateWib,
      usedCount: reservedRow.usedCount,
    };
  }

  const existing = await prisma.dailyQuota.findUnique({
    where: { userId_dateWib: { userId, dateWib } },
    select: { usedCount: true },
  });
  const used = Math.max(existing?.usedCount ?? dailyQuotaLimit, dailyQuotaLimit);

  return {
    reserved: false,
    dateWib,
    quota: buildQuotaStatus(used, dailyQuotaLimit, now),
  };
}

export async function refundDailyQuota(
  prisma: PrismaClient,
  userId: string,
  dateWib: string,
): Promise<void> {
  await prisma.dailyQuota.updateMany({
    where: {
      userId,
      dateWib,
      usedCount: { gt: 0 },
    },
    data: {
      usedCount: { decrement: 1 },
    },
  });
}
