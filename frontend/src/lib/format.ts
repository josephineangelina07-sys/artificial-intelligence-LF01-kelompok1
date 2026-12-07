// Date and time helpers. The API sends UTC timestamps and `YYYY-MM-DD` dates
// in WIB; everything shown to the reader is in WIB (Asia/Jakarta).

const WIB = "Asia/Jakarta";
const SHORT_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MEI",
  "JUN",
  "JUL",
  "AGU",
  "SEP",
  "OKT",
  "NOV",
  "DES",
];

/** Today's date in WIB as `YYYY-MM-DD`. */
export function wibToday(): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: WIB }).format(new Date());
}

/** Adds `days` (may be negative) to a `YYYY-MM-DD` date. */
export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** `2026-12-06` → `6 DES 2026`. */
export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) {
    return isoDate;
  }
  return `${d} ${SHORT_MONTHS[m - 1]} ${y}`;
}

/** Label for the date picker: `HARI INI · 6 DES 2026`, `KEMARIN · …`, or the date. */
export function dateLabel(isoDate: string, today = wibToday()): string {
  const short = formatShortDate(isoDate);
  if (isoDate === today) {
    return `HARI INI · ${short}`;
  }
  if (isoDate === shiftDate(today, -1)) {
    return `KEMARIN · ${short}`;
  }
  return short;
}

/** UTC timestamp → `12:00 WIB`. */
export function formatWibTime(isoUtc: string): string {
  const time = new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(isoUtc))
    .replace(".", ":");
  return `${time} WIB`;
}

/** UTC timestamp → `6 DES 2026` (date in WIB). */
export function formatWibDate(isoUtc: string): string {
  const isoDate = new Intl.DateTimeFormat("en-CA", { timeZone: WIB }).format(
    new Date(isoUtc),
  );
  return formatShortDate(isoDate);
}
