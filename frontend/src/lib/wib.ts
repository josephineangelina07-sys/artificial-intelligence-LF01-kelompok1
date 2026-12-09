export const WIB_TIMEZONE = "Asia/Jakarta";

const wibDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: WIB_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const wibFullDateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const wibShortDateWithYearFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIMEZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const wibShortDateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIMEZONE,
  day: "numeric",
  month: "short",
});

const wibTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Returns today's `YYYY-MM-DD` calendar date in WIB (`Asia/Jakarta`). */
export function getTodayWibDate(now: Date = new Date()): string {
  return wibDateFormatter.format(now);
}

/** Checks whether `value` is a real `YYYY-MM-DD` calendar date. */
export function isValidWibDateString(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

function parseWibNoonDate(dateStr: string): Date | null {
  if (!isValidWibDateString(dateStr)) {
    return null;
  }
  return new Date(`${dateStr}T12:00:00Z`);
}

/** Formats `YYYY-MM-DD` into an Indonesian full date (e.g. `Rabu, 9 Desember 2026`). */
export function formatWibFullDate(dateStr: string): string {
  const date = parseWibNoonDate(dateStr);
  if (!date) {
    return dateStr;
  }
  return wibFullDateFormatter.format(date);
}

/** Formats `YYYY-MM-DD` into a compact Indonesian date (e.g. `9 Des 2026`). */
export function formatWibShortDate(
  dateStr: string,
  opts: { includeYear?: boolean } = {},
): string {
  const date = parseWibNoonDate(dateStr);
  if (!date) {
    return dateStr;
  }
  const { includeYear = true } = opts;
  return includeYear
    ? wibShortDateWithYearFormatter.format(date)
    : wibShortDateFormatter.format(date);
}

/** Formats an ISO 8601 UTC timestamp into `HH:mm WIB`. */
export function formatWibTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  // id-ID locale may format time as "01.30" on Node/V8; normalize to "01:30 WIB".
  const hhmm = wibTimeFormatter.format(date).replace(/\./g, ":");
  return `${hhmm} WIB`;
}
