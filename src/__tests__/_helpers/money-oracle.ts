import type { RoundingMode } from "../../index";

/** Deterministic Mulberry32 PRNG for reproducible property/differential test suites. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Independent exact BigInt rational oracle for monthly PMT and rounding.
 * Intentionally does NOT import any production rounding, Decimal, parser, or PMT helpers.
 */
export function oracleGcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function oracleParseAnnualRateToMonthlyFraction(rateStr: string): [bigint, bigint] {
  const trimmed = rateStr.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Oracle only accepts plain non-negative decimal rate strings, got: ${rateStr}`);
  }
  const intPart = match[1]!;
  const fracPart = match[2] ?? "";
  const scale = 10n ** BigInt(fracPart.length);
  const rawNum = BigInt(intPart + fracPart);
  const rawDen = scale * 12n;
  if (rawNum === 0n) return [0n, 1n];
  const g = oracleGcd(rawNum, rawDen);
  return [rawNum / g, rawDen / g];
}

export function oracleRoundFraction(num: bigint, den: bigint, mode: RoundingMode): bigint {
  const neg = num < 0n;
  const absNum = neg ? -num : num;
  const q = absNum / den;
  const r = absNum % den;
  if (r === 0n) return neg ? -q : q;

  let roundAway = false;
  if (mode === "up") roundAway = true;
  else if (mode === "down") roundAway = false;
  else if (mode === "ceil") roundAway = !neg;
  else if (mode === "floor") roundAway = neg;
  else {
    const twiceRem = r * 2n;
    if (twiceRem > den) roundAway = true;
    else if (twiceRem === den) {
      if (mode === "half-up") roundAway = true;
      else if (mode === "half-down") roundAway = false;
      else if (mode === "half-even") roundAway = q % 2n !== 0n;
    }
  }
  const mag = roundAway ? q + 1n : q;
  return neg ? -mag : mag;
}

export function oraclePmtMinorUnits(
  principalMinor: bigint,
  annualRateStr: string,
  months: number,
  mode: RoundingMode = "half-even",
): bigint {
  const [a, b] = oracleParseAnnualRateToMonthlyFraction(annualRateStr);
  if (a === 0n) {
    return oracleRoundFraction(principalMinor, BigInt(months), mode);
  }
  if (months === 1) {
    // Single-period convention: principal + rounded(period interest)
    const interest = oracleRoundFraction(principalMinor * a, b, mode);
    return principalMinor + interest;
  }
  const n = BigInt(months);
  const ab = a + b;
  const abN = ab ** n;
  const bN = b ** n;
  const num = principalMinor * a * abN;
  const den = b * (abN - bN);
  return oracleRoundFraction(num, den, mode);
}

export function oracleFormatMinor(minor: bigint, fractionDigits: number): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const digits = abs.toString().padStart(fractionDigits + 1, "0");
  if (fractionDigits === 0) return (neg ? "-" : "") + digits;
  return (neg ? "-" : "") + digits.slice(0, -fractionDigits) + "." + digits.slice(-fractionDigits);
}

export function oracleParseFixedMinor(text: string, fractionDigits: number): bigint {
  const neg = text.startsWith("-");
  const body = neg ? text.slice(1) : text;
  const parts = body.split(".");
  const whole = parts[0]!;
  const frac = parts[1] ?? "";
  if (frac.length !== fractionDigits) {
    throw new Error(`Expected ${fractionDigits} fractional digits in "${text}"`);
  }
  const mag = BigInt(whole + frac);
  return neg ? -mag : mag;
}
