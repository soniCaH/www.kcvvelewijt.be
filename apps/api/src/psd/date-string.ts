/**
 * The date text PSD gives a game, read in one place so the schema check and the
 * transforms cannot drift: the date part of `date`, at the separate `time`
 * field, else at the time part of `date` (#4085).
 */
export const gameDateString = (game: {
  readonly date: string;
  readonly time?: string | null | undefined;
}): string => {
  const [datePart, datePartTime] = game.date.split(" ");
  return `${datePart} ${game.time ?? datePartTime ?? "00:00"}`;
};

export const parseDateString = (
  dateStr: string,
): { date: Date; time: string } => {
  const [datePart, timePart = "00:00"] = dateStr.split(" ");
  const [year, month, day] = datePart!.split("-").map(Number);
  const [hour = 0, minute = 0] = timePart.split(":").map(Number);
  if ([year, month, day].some((n) => n == null || isNaN(n))) {
    throw new Error(`Invalid date string: "${dateStr}"`);
  }
  if (
    month! < 1 ||
    month! > 12 ||
    day! < 1 ||
    hour! < 0 ||
    hour! > 23 ||
    minute! < 0 ||
    minute! > 59
  ) {
    throw new Error(`Invalid date string: "${dateStr}"`);
  }
  const date = new Date(Date.UTC(year!, month! - 1, day!, hour, minute));
  if (isNaN(date.getTime())) {
    throw new Error(`Invalid date string: "${dateStr}"`);
  }
  if (
    date.getUTCFullYear() !== year! ||
    date.getUTCMonth() + 1 !== month! ||
    date.getUTCDate() !== day! ||
    date.getUTCHours() !== hour! ||
    date.getUTCMinutes() !== minute!
  ) {
    throw new Error(`Invalid date string: "${dateStr}"`);
  }
  return { date, time: timePart };
};

/** True when `parseDateString` accepts `dateStr`: the schema's check. */
export const isValidDateString = (dateStr: string): boolean => {
  try {
    parseDateString(dateStr);
    return true;
  } catch {
    return false;
  }
};
