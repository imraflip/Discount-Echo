interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parts(date: string): DateParts {
  const [year, month, day] = date.split('-').map(Number);
  return { year: year!, month: month!, day: day! };
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const { year, month, day } = parts(date);
  return month >= 1 && month <= 12 && day >= 1 && day <= lastDayOfMonth(year, month);
}

/** Moves a date by whole months. A day the new month does not have becomes its last day. */
export function addMonths(date: string, months: number): string {
  const { year, month, day } = parts(date);
  const index = year * 12 + (month - 1) + months;
  const newYear = Math.floor(index / 12);
  const newMonth = index - newYear * 12 + 1;
  const newDay = Math.min(day, lastDayOfMonth(newYear, newMonth));
  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}-${String(newDay).padStart(2, '0')}`;
}

/** Whole calendar months from one date to a later one, never below 0. */
export function monthsBetween(from: string, to: string): number {
  const start = parts(from);
  const end = parts(to);
  const months = (end.year - start.year) * 12 + (end.month - start.month);
  const anniversary = Math.min(start.day, lastDayOfMonth(end.year, end.month));
  return Math.max(0, end.day < anniversary ? months - 1 : months);
}
