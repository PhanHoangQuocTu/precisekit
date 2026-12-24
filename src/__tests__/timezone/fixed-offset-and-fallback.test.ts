import {
  createCircuitBreaker,
  endOfDayInTimeZone,
  getAbortError,
  getErrorCode,
  getTimeZoneOffset,
  hasErrorCode,
  startOfDayInTimeZone,
  toCalendarDateInTimeZone,
  utcToZonedParts,
  withFallback,
  zonedTimeToUtc,
} from "../../index";
import { getOffsetFormatter, resolveFixedOffsetSeconds, utcMsFromParts } from "../../utils/zone";

/** Node.js 20 has no `Intl` support for numeric offsets, so the oracle there formats the shifted instant in UTC. */
const nativeOffsets = (() => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: "+05:30" });
    return true;
  } catch {
    return false;
  }
})();
const oracleShift = (timeZone: string): number => {
  const match = /^([+-])(\d\d):(\d\d)$/.exec(timeZone);
  return nativeOffsets || !match ? 0 : (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
};

function intlOracleParts(instant: Date, timeZone: string) {
  const shift = oracleShift(timeZone);
  const parts = getOffsetFormatter(nativeOffsets || !/^[+-]/.test(timeZone) ? timeZone : "UTC").formatToParts(new Date(instant.getTime() + shift));
  let era = "";
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === "era") era = part.value;
    else if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
    else if (part.type === "hour") hour = Number(part.value);
    else if (part.type === "minute") minute = Number(part.value);
    else if (part.type === "second") second = Number(part.value);
  }
  if (era === "BC") year = 1 - year;
  if (hour === 24) hour = 0;
  const millisecond = instant.getUTCMilliseconds();
  const localAsUtc = utcMsFromParts(year, month, day, hour, minute, second, 0);
  const instantAtSecond = Math.floor(instant.getTime() / 1000) * 1000;
  const rawOffset = (localAsUtc - instantAtSecond) / 1000;
  return { year, month, day, hour, minute, second, millisecond, offsetSeconds: rawOffset === 0 ? 0 : rawOffset };
}

describe("v1.2.0 UTC/fixed-offset fast-path & withFallback", () => {
  describe("UTC & fixed-offset fast-path", () => {
    test("matches Intl.DateTimeFormat oracle across UTC, GMT, Etc/GMT±N, and ISO ±HH:MM offsets", () => {
      const zones = [
        "UTC",
        "utc",
        "Etc/UTC",
        "GMT",
        "Etc/GMT",
        "Etc/GMT+0",
        "Etc/GMT-0",
        "Etc/GMT0",
        "Etc/GMT-14",
        "Etc/GMT-7",
        "Etc/GMT-1",
        "Etc/GMT+1",
        "Etc/GMT+5",
        "Etc/GMT+12",
        "+00:00",
        "-00:00",
        "+07:00",
        "+05:30",
        "-09:45",
      ];
      const instants = [
        new Date("0000-01-01T00:00:00.000Z"),
        new Date("0050-06-15T12:34:56.789Z"),
        new Date("1970-01-01T00:00:00.000Z"),
        new Date("2024-02-29T23:59:59.999Z"),
        new Date("2026-01-15T17:30:00.250Z"),
        new Date("9999-12-31T23:59:59.999Z"),
      ];

      for (const zone of zones) {
        expect(resolveFixedOffsetSeconds(zone)).not.toBeUndefined();
        for (const instant of instants) {
          const actual = utcToZonedParts(instant, zone);
          const expected = intlOracleParts(instant, zone);
          expect(actual).toEqual({ ...expected, timeZone: zone });
          expect(Object.is(actual.offsetSeconds, -0)).toBe(false);
        }
      }
    });

    test("accelerates zonedTimeToUtc, calendar date, day bounds and offset helpers identically", () => {
      expect(zonedTimeToUtc("2026-01-15T17:30:00.250", "UTC").toISOString()).toBe("2026-01-15T17:30:00.250Z");
      expect(zonedTimeToUtc("2026-01-16T00:30:00", "Etc/GMT-7").toISOString()).toBe("2026-01-15T17:30:00.000Z");
      expect(zonedTimeToUtc("2026-01-16T00:30:00", "+07:00").toISOString()).toBe("2026-01-15T17:30:00.000Z");
      expect(zonedTimeToUtc("2026-01-15T12:30:00", "Etc/GMT+5").toISOString()).toBe("2026-01-15T17:30:00.000Z");

      expect(toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "UTC")).toBe("2026-01-15");
      expect(toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "+07:00")).toBe("2026-01-16");
      expect(startOfDayInTimeZone("2026-01-15T17:30:00Z", "UTC").toISOString()).toBe("2026-01-15T00:00:00.000Z");
      expect(endOfDayInTimeZone("2026-01-15T17:30:00Z", "UTC").toISOString()).toBe("2026-01-15T23:59:59.999Z");
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "UTC")).toBe(0);
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "Etc/GMT-7", { unit: "hours" })).toBe(7);
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "+05:30")).toBe(330);
    });

    test("preserves strict rejection for invalid fixed-offset lookalikes and non-string zones", () => {
      for (const invalid of ["Etc/GMT+13", "Etc/GMT+14", "Etc/GMT-15", "+24:00", "+07:60", "UTC+7", ""]) {
        expect(resolveFixedOffsetSeconds(invalid)).toBeUndefined();
        let caught: unknown;
        try {
          utcToZonedParts("2026-01-15T12:00:00Z", invalid);
        } catch (err) {
          caught = err;
        }
        expect(getErrorCode(caught)).toBe("ERR_INVALID_ARG_VALUE");
      }

      let typeErr: unknown;
      try {
        utcToZonedParts("2026-01-15T12:00:00Z", 123 as never);
      } catch (err) {
        typeErr = err;
      }
      expect(getErrorCode(typeErr)).toBe("ERR_INVALID_ARG_TYPE");

      let zonedTypeErr: unknown;
      try {
        zonedTimeToUtc("2026-01-15T12:00:00", null as never);
      } catch (err) {
        zonedTypeErr = err;
      }
      expect(getErrorCode(zonedTypeErr)).toBe("ERR_INVALID_ARG_TYPE");
    });
  });

  describe("withFallback", () => {
    test("returns primary result on success and falls back to static or dynamic fallback on failure", async () => {
      expect(await withFallback(() => "primary", "backup")).toBe("primary");
      expect(await withFallback(async () => 42, () => 0)).toBe(42);

      // Static fallback on async rejection and synchronous throw
      expect(await withFallback(() => Promise.reject(new Error("down")), "cached")).toBe("cached");
      expect(
        await withFallback(
          () => {
            throw new Error("sync-boom");
          },
          "safe",
        ),
      ).toBe("safe");

      // Dynamic sync/async fallback receives the original error and notifies onFallback
      const seen: string[] = [];
      const recovered = await withFallback(
        async () => {
          throw new Error("upstream-503");
        },
        async (err) => `recovered:${(err as Error).message}`,
        { onFallback: (err) => seen.push((err as Error).message) },
      );
      expect(recovered).toBe("recovered:upstream-503");
      expect(seen).toEqual(["upstream-503"]);
    });

    test("propagates AbortError by default and pairs cleanly with createCircuitBreaker", async () => {
      await expect(withFallback(() => Promise.reject(getAbortError()), "stale")).rejects.toMatchObject({
        name: "AbortError",
      });

      const breaker = createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 10_000 });
      await expect(breaker(() => Promise.reject(new Error("offline")))).rejects.toThrow("offline");

      // Only fall back when the circuit is open
      const fallbackOnlyOnOpen = await withFallback(
        () => breaker(() => "live"),
        () => "cached-prices",
        { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") },
      );
      expect(fallbackOnlyOnOpen).toBe("cached-prices");

      // Non-matching error propagates untouched
      await expect(
        withFallback(
          () => Promise.reject(new TypeError("validation")),
          "nope",
          { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") },
        ),
      ).rejects.toThrow("validation");
    });

    test("validates arguments with stable ERR_INVALID_ARG_TYPE codes", async () => {
      await expect(withFallback("not-fn" as never, "x")).rejects.toMatchObject({ code: "ERR_INVALID_ARG_TYPE" });
      await expect(withFallback(() => 1, 2, null as never)).rejects.toMatchObject({ code: "ERR_INVALID_ARG_TYPE" });
      await expect(withFallback(() => 1, 2, [] as never)).rejects.toMatchObject({ code: "ERR_INVALID_ARG_TYPE" });
      await expect(withFallback(() => 1, 2, { shouldFallback: "bad" as never })).rejects.toMatchObject({
        code: "ERR_INVALID_ARG_TYPE",
      });
      await expect(withFallback(() => 1, 2, { onFallback: 123 as never })).rejects.toMatchObject({
        code: "ERR_INVALID_ARG_TYPE",
      });
    });
  });
});
