export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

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

/**
 * Returns the previous `days` WIB calendar dates (`YYYY-MM-DD`), newest first,
 * excluding `now`'s own WIB date.
 */
export function getPreviousWibDateStrings(now: Date, days: number): string[] {
  if (days <= 0) {
    return [];
  }
  const { year, month, day } = getWibComponents(now);
  const dates: string[] = [];
  for (let offset = 1; offset <= days; offset += 1) {
    const d = new Date(Date.UTC(year, month, day - offset));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${dd}`);
  }
  return dates;
}

export function getNextWibMidnightIso(now: Date): string {
  const { year, month, day } = getWibComponents(now);
  return new Date(
    Date.UTC(year, month, day + 1, 0, 0, 0, 0) - WIB_OFFSET_MS,
  ).toISOString();
}

export function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}
