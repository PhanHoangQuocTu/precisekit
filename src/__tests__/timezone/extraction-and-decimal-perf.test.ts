import {
  addBusinessDays,
  createArrayNormalizer,
  createRecordNormalizer,
  debounce,
  divide,
  drop,
  enumerate,
  getErrorArgument,
  getTimeZoneOffset,
  hasErrorCode,
  modulo,
  multiply,
  safeToInteger,
  sort,
  sortBy,
  startOfWeek,
  strip,
  subtract,
  summary,
  take,
  throttle,
  utcToZonedParts,
  wait,
  withTimeout,
  zonedTimeToUtc,
} from "../../index";
import { Decimal } from "../../utils/decimal";

const expectErrorInfo = (
  fn: () => unknown,
  code: string,
  arg?: string,
  messagePart?: string,
) => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(hasErrorCode(caught, code as never)).toBe(true);
  if (arg !== undefined) {
    expect(getErrorArgument(caught)).toBe(arg);
  }
  if (messagePart !== undefined) {
    expect((caught as Error).message).toContain(messagePart);
  }
};

describe("v0.9.3 performance wave 2, validation polish & branch hardening", () => {
  describe("Decimal & arithmetic fast paths", () => {
    test("fast-path number/string parsing, sub, mod, cmp and IEEE 754 exact toNumber match exact semantics", () => {
      expect(summary(0.1, 0.2)).toBe(0.3);
      expect(summary(-0, -0)).toBe(0);
      expect(subtract(0.3, 0.1)).toBe(0.2);
      expect(subtract(0, 0.5)).toBe(-0.5);
      expect(subtract(0.5, 0)).toBe(0.5);
      expect(subtract("12345.6789", "0.6789")).toBe("12345");
      expect(multiply("12345.6789", "9876.54321")).toBe("121932631.112635269");
      expect(multiply(0.1, 3)).toBe(0.3);
      expect(divide(1, 4)).toBe(0.25);
      expect(modulo(5.5, 2)).toBe(1.5);
      expect(modulo("10.5", "0.3")).toBe("0");

      // Exhaustive IEEE 754 binary64 bit-exactness across powers of 10 (-23..23) and tricky mantissas
      const mantissas = [
        "1",
        "3",
        "12345",
        "4503599627370497", // 2^52 + 1
        "9007199254740990", // MAX_SAFE - 1
        "9007199254740991", // MAX_SAFE
        "999999999999999",
      ];
      for (const m of mantissas) {
        for (let exp = -23; exp <= 23; exp++) {
          const pos = `${m}e${exp}`;
          const neg = `-${m}e${exp}`;
          expect(Object.is(new Decimal(pos).toNumber(), Number(pos))).toBe(true);
          expect(Object.is(new Decimal(neg).toNumber(), Number(neg))).toBe(true);
        }
      }
      expect(() => new Decimal(null as never)).toThrow(SyntaxError);
      expect(() => new Decimal(undefined as never)).toThrow(SyntaxError);
      // Pre-parse exponent limit guards reject huge strings without allocating giant BigInts
      expectErrorInfo(() => summary("1".repeat(600_005), "1"), "ERR_OVERFLOW");
      expectErrorInfo(() => summary(`0.${"0".repeat(300_005)}1`, "1"), "ERR_UNDERFLOW");
      expect(summary("0".repeat(50_000), "1")).toBe("1");

      // Direct Decimal instance reuse & signed zero subtraction
      const a = new Decimal("1.50");
      const b = new Decimal("0.25");
      expect(a.add(b).toFixed()).toBe("1.75");
      expect(a.sub(b).toFixed()).toBe("1.25");
      expect(a.sub(a).toFixed()).toBe("0");
      expect(new Decimal(-0).sub(0).isNeg()).toBe(true);
      expect(new Decimal(0).sub(new Decimal(-0)).isNeg()).toBe(false);
      expect(new Decimal(0).sub(b).toFixed()).toBe("-0.25");
      expect(a.sub(0).toFixed()).toBe("1.5");
      expect(a.mul(b).toFixed()).toBe("0.375");
      expect(a.cmp(b)).toBe(1);
      expect(b.cmp(a)).toBe(-1);
      expect(a.cmp(a)).toBe(0);
      expect(new Decimal("+42.000").toFixed()).toBe("42");
      expect(new Decimal("-0.000").isZero()).toBe(true);
      expect(new Decimal(42).toFixed()).toBe("42");
      expect(new Decimal(-9007199254740991).toFixed()).toBe("-9007199254740991");
    });
  });

  describe("Timezone allocation-free extraction & historical years", () => {
    test("utcToZonedParts and zonedTimeToUtc handle modern, historical (<100) and LRU eviction cleanly", () => {
      const modern = utcToZonedParts("2026-01-15T17:30:00.250Z", "Asia/Ho_Chi_Minh");
      expect(modern).toEqual({
        year: 2026,
        month: 1,
        day: 16,
        hour: 0,
        minute: 30,
        second: 0,
        millisecond: 250,
        offsetSeconds: 25200,
        timeZone: "Asia/Ho_Chi_Minh",
      });

      const historical = utcToZonedParts("0050-06-15T12:00:00.125Z", "UTC");
      expect(historical.year).toBe(50);
      expect(historical.month).toBe(6);
      expect(historical.day).toBe(15);
      expect(historical.millisecond).toBe(125);
      expect(historical.offsetSeconds).toBe(0);

      const roundTripHist = zonedTimeToUtc("0050-06-15T12:00:00.125", "UTC");
      expect(roundTripHist.getUTCFullYear()).toBe(50);
      expect(roundTripHist.getUTCMilliseconds()).toBe(125);

      // Exercise recency refresh across multiple distinct zones
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "UTC", { unit: "seconds" })).toBe(0);
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "Asia/Tokyo", { unit: "hours" })).toBe(9);
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "Asia/Tokyo", { unit: "hours" })).toBe(9);
      expect(getTimeZoneOffset("2026-01-15T12:00:00Z", "UTC", { unit: "hours" })).toBe(0);
    });
  });

  describe("Pre-compiled createRecordNormalizer fast path & fallback parity", () => {
    test("compiled normalizer handles descriptors, nested normalizers, unknownKeys, accessors and errors", () => {
      const nestedAddress = createRecordNormalizer({ city: strip });
      const compiled = createRecordNormalizer(
        {
          name: strip,
          age: { normalize: safeToInteger, default: "18" },
          nickname: { normalize: strip, optional: true },
          note: { normalize: strip, nullable: true },
          address: nestedAddress,
          tags: createArrayNormalizer(createRecordNormalizer({ label: strip })),
        },
        { unknownKeys: "reject" },
      );

      const ok = compiled({
        name: "  Minh  ",
        note: null,
        address: { city: "  Hanoi  " },
        tags: [{ label: " core " }],
      });
      expect(ok).toEqual({
        success: true,
        data: {
          name: "Minh",
          age: 18,
          note: null,
          address: { city: "Hanoi" },
          tags: [{ label: "core" }],
        },
      });

      const withUndefOpt = compiled({
        name: "An",
        nickname: undefined,
        note: "ok",
        address: { city: "Hue" },
        tags: [],
      });
      expect(withUndefOpt.success).toBe(true);
      if (withUndefOpt.success) {
        expect("nickname" in withUndefOpt.data).toBe(true);
        expect(withUndefOpt.data.nickname).toBeUndefined();
      }

      const fail = compiled({
        name: 123,
        note: "ok",
        address: { city: 42 },
        tags: [{ label: 99 }],
        extra: "forbidden",
      });
      expect(fail.success).toBe(false);
      if (!fail.success) {
        expect(fail.errors.map((e) => `${e.path.join(".")}:${e.code}`)).toEqual([
          "name:INVALID_FIELD",
          "address.city:INVALID_FIELD",
          "tags.0.label:INVALID_FIELD",
          "extra:UNKNOWN_FIELD",
        ]);
      }

      // Accessor property on input is rejected without invoking getter
      const getter = jest.fn(() => "boom");
      const hostile: Record<string, unknown> = { name: "An", note: null, address: { city: "HN" }, tags: [] };
      Object.defineProperty(hostile, "age", { get: getter, enumerable: true });
      const hostileResult = compiled(hostile);
      expect(hostileResult.success).toBe(false);
      expect(getter).not.toHaveBeenCalled();

      // Non-plain input
      expect(compiled(null)).toEqual({
        success: false,
        errors: [{ path: [], code: "INVALID_RECORD", message: "Normalization failed: INVALID_RECORD" }],
      });

      // Fallback path for invalid schema never throws at creation time
      const badSchema = createRecordNormalizer({ a: "not-a-fn" } as never);
      expect(badSchema({ a: 1 }).success).toBe(false);
      const badOpts = createRecordNormalizer({ a: strip }, { unknownKeys: "bad" as never });
      expect(badOpts({ a: "ok" }).success).toBe(false);
    });
  });

  describe("Polished validation messages across timezone, date & array", () => {
    test("validation errors include argument names and received values", () => {
      expectErrorInfo(() => zonedTimeToUtc({ year: 2026.5, month: 1, day: 1 }, "UTC"), "ERR_INVALID_ARG_TYPE", "year", "received 2026.5");
      expectErrorInfo(() => zonedTimeToUtc({ year: 2026, month: 13, day: 1 }, "UTC"), "ERR_OUT_OF_RANGE", "month", "received 13");
      expectErrorInfo(() => zonedTimeToUtc(123 as never, "UTC"), "ERR_INVALID_ARG_TYPE", "input", "received 123");
      expectErrorInfo(() => zonedTimeToUtc("2026-01-01", "UTC", [] as never), "ERR_INVALID_ARG_TYPE", "options", "received an array");
      expectErrorInfo(
        () => zonedTimeToUtc("2026-01-01", "UTC", { disambiguation: "bad" as never }),
        "ERR_INVALID_ARG_VALUE",
        "options.disambiguation",
        '"bad"',
      );
      expectErrorInfo(() => getTimeZoneOffset(new Date(), "UTC", [] as never), "ERR_INVALID_ARG_TYPE", "options", "received an array");
      expectErrorInfo(
        () => getTimeZoneOffset(new Date(), "UTC", { unit: "days" as never }),
        "ERR_INVALID_ARG_VALUE",
        "options.unit",
        '"days"',
      );
      expectErrorInfo(
        () => getTimeZoneOffset(new Date(), "UTC", { direction: "west" as never }),
        "ERR_INVALID_ARG_VALUE",
        "options.direction",
        '"west"',
      );

      expectErrorInfo(
        () => addBusinessDays("2026-02-30", 1),
        "ERR_INVALID_ARG_VALUE",
        undefined,
        '"2026-02-30"',
      );
      expectErrorInfo(
        () => addBusinessDays("2026-01-01", 1, { weekend: [7] as never }),
        "ERR_INVALID_ARG_VALUE",
        "options.weekend",
        "received an array",
      );
      expectErrorInfo(
        () => addBusinessDays("2026-01-01", 1, { holidays: "2026-01-02" as never }),
        "ERR_INVALID_ARG_TYPE",
        "options.holidays",
        '"2026-01-02"',
      );
      expectErrorInfo(
        () => startOfWeek(new Date(), { weekStartsOn: 7 as never }),
        "ERR_INVALID_ARG_VALUE",
        "options.weekStartsOn",
        "received 7",
      );

      expectErrorInfo(() => sort("not-array" as never), "ERR_INVALID_ARG_TYPE", "array", '"not-array"');
      expectErrorInfo(() => take([1, 2], -1), "ERR_OUT_OF_RANGE", "count", "received -1");
      expectErrorInfo(() => drop([1, 2], -2), "ERR_OUT_OF_RANGE", "count", "received -2");
      expectErrorInfo(() => enumerate(null as never), "ERR_INVALID_ARG_TYPE", "array", "received null");
      expectErrorInfo(() => sortBy([1, 2], (x) => x, "sideways" as never), "ERR_INVALID_ARG_VALUE", "order", '"sideways"');
    });
  });

  describe("debounce, throttle & withTimeout edge branches", () => {
    test("debounce cancel/flush and throttle leading/trailing/cancel behave cleanly", async () => {
      const seen: number[] = [];
      const d = debounce((n: number) => {
        seen.push(n);
        return n * 10;
      }, 40);
      d.cancel(); // no active timer
      expect(d.flush()).toBeUndefined(); // no active timer
      d(1);
      d(2);
      expect(d.flush()).toBe(20);
      expect(seen).toEqual([2]);
      d(3);
      d.cancel();
      await wait(55);
      expect(seen).toEqual([2]);

      const tSeen: number[] = [];
      const tNoLead = throttle((n: number) => {
        tSeen.push(n);
        return n;
      }, 30, { leading: false, trailing: true });
      tNoLead.cancel();
      expect(tNoLead(1)).toBeUndefined();
      tNoLead(2);
      await wait(45);
      expect(tSeen).toEqual([2]);

      const tCancel = throttle((n: number) => tSeen.push(n), 60, { leading: true, trailing: true });
      tCancel(10);
      tCancel(11);
      tCancel.cancel();
      await wait(75);
      expect(tSeen).toEqual([2, 10]);
    });

    test("withTimeout aborts cleanly while pending", async () => {
      const ac = new AbortController();
      const pending = withTimeout(new Promise(() => {}), 500, { signal: ac.signal });
      const errPromise = pending.then(() => null, (e: unknown) => e);
      ac.abort(new Error("user-cancelled"));
      const err = await errPromise;
      expect((err as Error).message).toBe("user-cancelled");
    });
  });
});
