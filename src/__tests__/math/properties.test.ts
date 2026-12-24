import {
  allocateMoney, chunk, compareMoney, flatten, fromMinorUnits, multiply, round, subtract, summary, toMinorUnits, unique,
} from "../../index";

// Seeded property tests without extra dependencies. Every property runs RUNS random cases from a fixed seed, so a
// failure reproduces exactly; the failing input is part of the assertion message.
const RUNS = 300;
const SEED = 0x5eed1234;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FRACTION = 12; // oracle scale: every generated decimal has at most 12 fraction digits
const SCALE = 10n ** BigInt(FRACTION);

// Independent oracle: a decimal string as a bigint scaled by 10^12.
function scaled(text: string): bigint {
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace(/^[+-]/, "").split(".");
  const value = BigInt(whole || "0") * SCALE + BigInt(fraction.padEnd(FRACTION, "0").slice(0, FRACTION));
  return negative ? -value : value;
}

function property(name: string, body: (random: () => number, int: (min: number, max: number) => number) => void): void {
  it(`${name} (${RUNS} cases, seed ${SEED.toString(16)})`, () => {
    const random = mulberry32(SEED);
    const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
    for (let run = 0; run < RUNS; run++) body(random, int);
  });
}

function decimal(int: (min: number, max: number) => number, maxFraction = FRACTION): string {
  const whole = String(int(0, 9)).repeat(1) + Array.from({ length: int(0, 11) }, () => int(0, 9)).join("");
  const fractionLength = int(0, maxFraction);
  const fraction = Array.from({ length: fractionLength }, () => int(0, 9)).join("");
  const sign = int(0, 1) === 1 ? "-" : "";
  const text = `${sign}${whole.replace(/^0+(?=\d)/, "")}${fraction ? `.${fraction}` : ""}`;
  return text === "-0" ? "0" : text;
}

describe("exact arithmetic properties", () => {
  property("addition matches the bigint oracle and is commutative", (_r, int) => {
    const a = decimal(int), b = decimal(int);
    expect({ a, b, sum: scaled(summary(a, b)) }).toEqual({ a, b, sum: scaled(a) + scaled(b) });
    expect(scaled(summary(b, a))).toBe(scaled(summary(a, b)));
  });

  property("subtraction inverts addition", (_r, int) => {
    const a = decimal(int), b = decimal(int);
    expect({ a, b, back: scaled(subtract(summary(a, b), b)) }).toEqual({ a, b, back: scaled(a) });
  });

  property("multiplication is commutative and distributes over addition", (_r, int) => {
    const a = decimal(int, 4), b = decimal(int, 4), c = decimal(int, 4);
    expect(multiply(a, b)).toBe(multiply(b, a));
    const left = scaledWide(multiply(a, summary(b, c)));
    const right = scaledWide(summary(multiply(a, b), multiply(a, c)));
    expect({ a, b, c, left }).toEqual({ a, b, c, left: right });
  });

  property("round is idempotent and stays within half a unit", (_r, int) => {
    const value = decimal(int, 8), places = int(0, 6);
    const once = round(value, places, "half-up");
    expect(round(once, places, "half-up")).toBe(once);
    const unit = 10n ** BigInt(FRACTION - places);
    const delta = scaled(once) - scaled(value);
    expect({ value, places, within: (delta < 0n ? -delta : delta) * 2n <= unit }).toEqual({ value, places, within: true });
  });
});

// Products reach 24 fraction digits; compare them at an exact wider scale.
function scaledWide(text: string): bigint {
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace(/^[+-]/, "").split(".");
  const value = BigInt(whole || "0") * 10n ** 24n + BigInt(fraction.padEnd(24, "0").slice(0, 24));
  return negative ? -value : value;
}

describe("money properties", () => {
  const currencies: [string, number][] = [["USD", 2], ["JPY", 0], ["KWD", 3], ["VND", 0], ["EUR", 2]];

  property("minor units round-trip through toMinorUnits and fromMinorUnits", (_r, int) => {
    const [currency, digits] = currencies[int(0, currencies.length - 1)]!;
    const units = BigInt(int(0, 2_000_000_000)) * (int(0, 1) === 1 ? -1n : 1n);
    const text = fromMinorUnits(units, { currency });
    expect({ currency, units, back: toMinorUnits(text, { currency }) }).toEqual({ currency, units, back: units });
    expect(text.includes(".") ? text.split(".")[1]!.length : 0).toBe(digits);
  });

  property("allocateMoney conserves the total and never goes negative for positive amounts", (_r, int) => {
    const options = { currency: "USD" };
    const total = BigInt(int(0, 1_000_000_00));
    const ratios = Array.from({ length: int(1, 6) }, () => int(1, 9));
    const shares = allocateMoney(fromMinorUnits(total, options), ratios, options);
    const sum = shares.reduce((acc, share) => acc + toMinorUnits(share, options), 0n);
    expect({ total, ratios, sum }).toEqual({ total, ratios, sum: total });
    expect(shares.every((share) => toMinorUnits(share, options) >= 0n)).toBe(true);
    expect(shares).toHaveLength(ratios.length);
  });

  property("compareMoney agrees with the bigint oracle", (_r, int) => {
    const a = decimal(int, 2), b = decimal(int, 2);
    const expected = scaled(a) === scaled(b) ? 0 : scaled(a) < scaled(b) ? -1 : 1;
    expect({ a, b, order: compareMoney(a, b, { currency: "USD" }) }).toEqual({ a, b, order: expected });
  });
});

describe("collection properties", () => {
  property("chunk then flatten restores the input and never mutates it", (_r, int) => {
    const items = Array.from({ length: int(0, 40) }, () => int(-50, 50));
    const copy = [...items];
    const size = int(1, 9);
    const parts = chunk(items, size);
    expect(flatten(parts)).toEqual(items);
    expect(items).toEqual(copy);
    expect(parts.slice(0, -1).every((part) => part.length === size)).toBe(true);
  });

  property("unique keeps first occurrences in order", (_r, int) => {
    const items = Array.from({ length: int(0, 40) }, () => int(0, 9));
    const result = unique(items);
    expect(result).toEqual(items.filter((value, index) => items.indexOf(value) === index));
    expect(new Set(result).size).toBe(result.length);
  });
});
