/**
 * The date text PSD gives a game, read in one place so the schema check and the
 * transforms cannot drift: the date part of `date`, at the separate `time`
 * field, else at the time part of `date` (#4085).
 */
export const gameDateString = (game: {
  readonly date: string;
  readonly time?: string | null | undefined;
}): string => {
  const [datePart, datePartTime] = game.date.split(/\s+/);
  return `${datePart} ${game.time ?? datePartTime ?? "00:00"}`;
};

/**
 * Reads `"YYYY-MM-DD"` or `"YYYY-MM-DD HH:MM"` (any run of spaces between the
 * two) as Brussels wall-clock stored in UTC fields; `undefined` when the text
 * is not a real date and time, an empty time part included.
 */
export const readDateString = (
  dateStr: string,
): { date: Date; time: string } | undefined => {
  const [datePart, timePart = "00:00"] = dateStr.split(/\s+/);
  if (timePart === "") return undefined;
  const [year, month, day] = datePart!.split("-").map(Number);
  const [hour = 0, minute = 0] = timePart.split(":").map(Number);
  if ([year, month, day].some((n) => n == null || isNaN(n))) return undefined;
  if (
    month! < 1 ||
    month! > 12 ||
    day! < 1 ||
    hour! < 0 ||
    hour! > 23 ||
    minute! < 0 ||
    minute! > 59
  ) {
    return undefined;
  }
  const date = new Date(Date.UTC(year!, month! - 1, day!, hour, minute));
  if (
    isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year! ||
    date.getUTCMonth() + 1 !== month! ||
    date.getUTCDate() !== day! ||
    date.getUTCHours() !== hour! ||
    date.getUTCMinutes() !== minute!
  ) {
    return undefined;
  }
  return { date, time: timePart };
};

/** True when `readDateString` accepts `dateStr`: the schema's check. */
export const isValidDateString = (dateStr: string): boolean =>
  readDateString(dateStr) !== undefined;

/** `readDateString` for a date that already passed the schema check. */
export const parseDateString = (
  dateStr: string,
): { date: Date; time: string } => {
  const read = readDateString(dateStr);
  if (read === undefined) {
    throw new Error(`Invalid date string: "${dateStr}"`);
  }
  return read;
};
