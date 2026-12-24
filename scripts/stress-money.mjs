// Reproducible large-scale money & amortization differential stress script.
// Usage: node scripts/stress-money.mjs [--seed 134001] [--cases 5000]
import Decimal from "decimal.js";
import {
  allocateMoney,
  amortizeLoan,
  calculateTax,
  compoundInterest,
  multiplyMoney,
  splitMoney,
} from "../dist/index.mjs";

const args = process.argv.slice(2);
const seedIdx = args.indexOf("--seed");
const casesIdx = args.indexOf("--cases");
const seed = seedIdx >= 0 ? Number(args[seedIdx + 1]) : 134001;
const cases = casesIdx >= 0 ? Number(args[casesIdx + 1]) : 5000;

function mulberry32(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OracleDec = Decimal.clone({ precision: 150 });
const modes = ["up", "down", "ceil", "floor", "half-up", "half-down", "half-even"];
const decModes = {
  up: OracleDec.ROUND_UP,
  down: OracleDec.ROUND_DOWN,
  ceil: OracleDec.ROUND_CEIL,
  floor: OracleDec.ROUND_FLOOR,
  "half-up": OracleDec.ROUND_HALF_UP,
  "half-down": OracleDec.ROUND_HALF_DOWN,
  "half-even": OracleDec.ROUND_HALF_EVEN,
};

const rand = mulberry32(seed);
const t0 = performance.now();
let checked = 0;

for (let i = 0; i < cases; i++) {
  const cents = Math.floor(rand() * 10_000_000) + 1;
  const principal = (cents / 100).toFixed(2);
  const rate = (Math.floor(rand() * 3000) / 10000).toFixed(4);
  const months = [1, 2, 3, 6, 12, 24, 60, 120, 360][Math.floor(rand() * 9)];
  const mode = modes[Math.floor(rand() * modes.length)];

  const loan = amortizeLoan(principal, rate, months, { currency: "USD", roundingMode: mode });
  let sumP = 0n;
  let sumI = 0n;
  for (const row of loan.schedule) {
    sumP += BigInt(row.principal.replace(".", ""));
    sumI += BigInt(row.interest.replace(".", ""));
  }
  if (sumP !== BigInt(cents) || loan.schedule[months - 1].balance !== "0.00") {
    throw new Error(`Amortize invariant failure at case ${i}: ${JSON.stringify({ principal, rate, months, mode })}`);
  }
  if (months === 1 && (loan.monthlyPayment !== loan.schedule[0].payment || loan.monthlyPayment !== loan.totalPayment)) {
    throw new Error(`Single-period mismatch at case ${i}: ${JSON.stringify({ principal, rate, mode, loan })}`);
  }

  const taxMode = rand() < 0.5 ? "exclusive" : "inclusive";
  const tax = calculateTax(principal, rate, { currency: "USD", mode: taxMode, roundingMode: mode });
  const subBig = BigInt(tax.subtotal.replace(".", ""));
  const taxBig = BigInt(tax.tax.replace(".", ""));
  const totBig = BigInt(tax.total.replace(".", ""));
  if (subBig + taxBig !== totBig) {
    throw new Error(`Tax identity failure at case ${i}: ${JSON.stringify({ principal, rate, taxMode, mode, tax })}`);
  }

  const factor = (Math.floor(rand() * 10000) / 1000).toFixed(3);
  const mult = multiplyMoney(principal, factor, { currency: "USD", roundingMode: mode });
  const expectedMult = new OracleDec(principal).mul(factor).toDecimalPlaces(2, decModes[mode]).toFixed(2);
  if (mult !== (expectedMult === "-0.00" ? "0.00" : expectedMult)) {
    throw new Error(`multiplyMoney mismatch at case ${i}: got ${mult}, expected ${expectedMult}`);
  }

  const alloc = allocateMoney(principal, [1, 2, 3, 5], { currency: "USD" });
  const allocSum = alloc.reduce((acc, v) => acc + BigInt(v.replace(".", "")), 0n);
  if (allocSum !== BigInt(cents)) {
    throw new Error(`allocateMoney sum mismatch at case ${i}`);
  }

  const split = splitMoney(principal, 7, { currency: "USD" });
  const splitSum = split.reduce((acc, v) => acc + BigInt(v.replace(".", "")), 0n);
  if (splitSum !== BigInt(cents)) {
    throw new Error(`splitMoney sum mismatch at case ${i}`);
  }

  if (i % 10 === 0) {
    const cpy = [1, 4, 12][Math.floor(rand() * 3)];
    const years = Math.floor(rand() * 10) + 1;
    const ci = compoundInterest(principal, rate, years, { currency: "USD", compoundsPerYear: cpy, roundingMode: mode });
    const expCi = new OracleDec(principal)
      .mul(new OracleDec(1).add(new OracleDec(rate).div(cpy)).pow(cpy * years))
      .toDecimalPlaces(2, decModes[mode])
      .toFixed(2);
    if (ci.total !== expCi) {
      throw new Error(`compoundInterest mismatch at case ${i}: got ${ci.total}, expected ${expCi}`);
    }
  }
  checked++;
}

const elapsedMs = (performance.now() - t0).toFixed(1);
console.log(`Money stress verified: ${checked} seeded cases (seed=${seed}) passed in ${elapsedMs}ms.`);
