import { assertObject } from "../../../utils/validate";
import { extractZonedParts } from "../../../utils/zone";
import { civilMidnight, matchesDay, resolveInstant } from "./calendar";
import { resolveCron } from "./parser";
import type { MatchesCronOptions, ParsedCron } from "./types";

/**
 * True when the wall-clock minute containing `date` satisfies the expression; seconds and milliseconds are ignored.
 * The wall clock is UTC unless `options.timeZone` is set, never the system zone. An unknown zone throws.
 * @example matchesCron("0 9 * * MON-FRI", new Date("2026-01-05T02:00:30Z"), { timeZone: "Asia/Ho_Chi_Minh" }) // true
 */
export function matchesCron(cron: string | ParsedCron, date: Date | number, options: MatchesCronOptions = {}): boolean {
  const parsed = resolveCron(cron);
  const instant = resolveInstant(date, "date");
  assertObject(options, "options");
  const { year, month, day, hour, minute } = extractZonedParts(instant, options.timeZone === undefined ? "UTC" : options.timeZone);
  return parsed.minutes.includes(minute) && parsed.hours.includes(hour) && matchesDay(parsed, civilMidnight(year, month, day));
}
