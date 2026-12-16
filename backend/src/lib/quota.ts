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
  /** True for a User on `UNLIMITED_QUOTA_EMAILS`; `remaining` then equals `limit`. */
  unlimited: boolean;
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

/**
 * Parses `UNLIMITED_QUOTA_EMAILS`: comma-separated emails, trimmed and
 * lowercased, blank entries dropped. Unset or blank means nobody.
 */
export function parseUnlimitedQuotaEmails(
  raw: string | undefined,
): ReadonlySet<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0),
  );
}

/**
 * Whether a User's DailyQuota is lifted. `email` must be the verified email
 * from the auth token, never a value the client sent.
 */
export function hasUnlimitedQuota(
  unlimitedQuotaEmails: ReadonlySet<string>,
  email: string,
): boolean {
  return unlimitedQuotaEmails.has(email.trim().toLowerCase());
}

export function buildQuotaStatus(
  used: number,
  limit: number,
  now: Date,
  unlimited: boolean,
): QuotaStatus {
  return {
    used,
    limit,
    remaining: unlimited ? limit : Math.max(0, limit - used),
    resetsAt: getNextWibMidnightIso(now),
    unlimited,
  };
}

export async function getUserQuotaStatus(
  prisma: PrismaClient,
  userId: string,
  dailyQuotaLimit: number,
  now: Date,
  unlimited: boolean,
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

  return buildQuotaStatus(
    dailyQuota?.usedCount ?? 0,
    dailyQuotaLimit,
    now,
    unlimited,
  );
}

export type ReserveDailyQuotaResult =
  | { reserved: true; dateWib: string; usedCount: number }
  | { reserved: false; dateWib: string; quota: QuotaStatus };

async function rejectReservation(
  prisma: PrismaClient,
  userId: string,
  dailyQuotaLimit: number,
  units: number,
  now: Date,
  dateWib: string,
): Promise<ReserveDailyQuotaResult> {
  const status = await getUserQuotaStatus(
    prisma,
    userId,
    dailyQuotaLimit,
    now,
    false,
  );
  // A rejection means fewer than `units` were left, even if a refund landed
  // since; never report enough remaining for this reservation.
  const used = Math.max(status.used, dailyQuotaLimit - units + 1);

  return {
    reserved: false,
    dateWib,
    quota: buildQuotaStatus(used, dailyQuotaLimit, now, false),
  };
}

/**
 * Atomically reserves `units` of the User's DailyQuota for today, all or
 * nothing: it succeeds only if `usedCount + units <= dailyQuotaLimit`.
 */
export async function reserveDailyQuota(
  prisma: PrismaClient,
  userId: string,
  dailyQuotaLimit: number,
  now: Date,
  units = 1,
): Promise<ReserveDailyQuotaResult> {
  const dateWib = getWibDateString(now);

  if (units > dailyQuotaLimit) {
    return rejectReservation(
      prisma,
      userId,
      dailyQuotaLimit,
      units,
      now,
      dateWib,
    );
  }

  const rows = await prisma.$queryRaw<Array<{ usedCount: number }>>`
    INSERT INTO "DailyQuota" ("id", "userId", "dateWib", "usedCount", "updatedAt")
    VALUES (${randomUUID()}, ${userId}::uuid, ${dateWib}, ${units}, NOW())
    ON CONFLICT ("userId", "dateWib")
    DO UPDATE SET
      "usedCount" = "DailyQuota"."usedCount" + ${units},
      "updatedAt" = NOW()
    WHERE "DailyQuota"."usedCount" + ${units} <= ${dailyQuotaLimit}
    RETURNING "usedCount"
  `;

  const reservedRow = rows.at(0);
  if (reservedRow) {
    return {
      reserved: true,
      dateWib,
      usedCount: reservedRow.usedCount,
    };
  }

  return rejectReservation(
    prisma,
    userId,
    dailyQuotaLimit,
    units,
    now,
    dateWib,
  );
}

/** Gives back `units` reserved on `dateWib`, never going below 0. */
/** Takes a transaction client too, so a refund can commit with the change it undoes. */
export async function refundDailyQuota(
  prisma: Pick<PrismaClient, "$executeRaw">,
  userId: string,
  dateWib: string,
  units = 1,
): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "DailyQuota"
    SET
      "usedCount" = GREATEST("usedCount" - ${units}, 0),
      "updatedAt" = NOW()
    WHERE "userId" = ${userId}::uuid
      AND "dateWib" = ${dateWib}
      AND "usedCount" > 0
  `;
}
