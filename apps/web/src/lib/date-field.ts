const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

interface Ymd {
  year: number;
  month: number; // 1-12
  day: number;
}

function parseDay(iso: string): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/** Calendar-day ordinal (days since an arbitrary epoch), immune to DST and time zones. */
function dayNumber({ year, month, day }: Ymd): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * The text on a date field button: "Today", "Yesterday", "8 Dec", or
 * "8 Dec 2025" for another year. `iso` and `today` are local calendar days
 * (YYYY-MM-DD, see `toLocalDateString`); no time zone conversion happens here.
 */
export function dateFieldLabel(iso: string, today: string): string {
  const d = parseDay(iso);
  const t = parseDay(today);
  if (!d || !t) return iso;
  const diff = dayNumber(t) - dayNumber(d);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const base = `${d.day} ${MONTHS[d.month - 1] ?? ""}`;
  return d.year === t.year ? base : `${base} ${d.year}`;
}

/** Whether `iso` is a calendar day after `today` (both YYYY-MM-DD, local). */
export function isFutureDay(iso: string, today: string): boolean {
  const d = parseDay(iso);
  const t = parseDay(today);
  if (!d || !t) return false;
  return dayNumber(d) > dayNumber(t);
}

/** "10 Dec" style short day, no relative words; used by the picker chips. */
export function shortDay(iso: string): string {
  const d = parseDay(iso);
  if (!d) return iso;
  return `${d.day} ${MONTHS[d.month - 1] ?? ""}`;
}
