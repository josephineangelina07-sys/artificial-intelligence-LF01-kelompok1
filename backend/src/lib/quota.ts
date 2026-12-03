export const DEFAULT_DAILY_QUOTA_LIMIT = 15;
export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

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

function getWibComponents(now: Date): {
  year: number;
  month: number;
  day: number;
} {
  const wibTime = new Date(now.getTime() + WIB_OFFSET_MS);
  return {
    year: wibTime.getUTCFullYear(),
    month: wibTime.getUTCMonth(),
    day: wibTime.getUTCDate(),
  };
}

export function getWibDateString(now: Date): string {
  const { year, month, day } = getWibComponents(now);
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function getNextWibMidnightIso(now: Date): string {
  const { year, month, day } = getWibComponents(now);
  return new Date(
    Date.UTC(year, month, day + 1, 0, 0, 0, 0) - WIB_OFFSET_MS,
  ).toISOString();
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
