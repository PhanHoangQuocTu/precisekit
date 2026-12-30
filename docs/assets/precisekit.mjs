// src/utils/errors.ts
var NUMERIC_TYPE_ERROR_TAG = /* @__PURE__ */ Symbol.for("@fatdevcon/precisekit/NumericTypeError");
var NUMERIC_RANGE_ERROR_TAG = /* @__PURE__ */ Symbol.for("@fatdevcon/precisekit/NumericRangeError");
function hasErrorTag(value, tag) {
  if (typeof value !== "object" || value === null) return false;
  try {
    return value[tag] === true;
  } catch {
    return false;
  }
}
var ARGUMENT_PREFIX = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*) (?:must|requires|needs)\b/;
function argumentName(message) {
  return ARGUMENT_PREFIX.exec(message)?.[1];
}
var NumericTypeError = class extends TypeError {
  constructor(code, message) {
    super(message);
    this.name = "NumericTypeError";
    this.code = code;
    const argument = argumentName(message);
    if (argument !== void 0) this.argument = argument;
    Object.defineProperty(this, NUMERIC_TYPE_ERROR_TAG, { value: true });
  }
  static [Symbol.hasInstance](value) {
    return Function.prototype[Symbol.hasInstance].call(this, value) || hasErrorTag(value, NUMERIC_TYPE_ERROR_TAG);
  }
};
var NumericRangeError = class extends RangeError {
  constructor(code, message) {
    super(message);
    this.name = "NumericRangeError";
    this.code = code;
    const argument = argumentName(message);
    if (argument !== void 0) this.argument = argument;
    Object.defineProperty(this, NUMERIC_RANGE_ERROR_TAG, { value: true });
  }
  static [Symbol.hasInstance](value) {
    return Function.prototype[Symbol.hasInstance].call(this, value) || hasErrorTag(value, NUMERIC_RANGE_ERROR_TAG);
  }
};
function codedTypeError(code, message) {
  const error2 = new TypeError(message);
  error2.code = code;
  const argument = argumentName(message);
  if (argument !== void 0) error2.argument = argument;
  return error2;
}
function codedRangeError(code, message) {
  const error2 = new RangeError(message);
  error2.code = code;
  const argument = argumentName(message);
  if (argument !== void 0) error2.argument = argument;
  return error2;
}
function hasErrorCode(error2, code) {
  if (typeof error2 !== "object" || error2 === null) return false;
  let actual;
  try {
    actual = error2.code;
  } catch {
    return false;
  }
  if (typeof actual !== "string" || actual.length === 0) return false;
  return code === void 0 ? true : actual === code;
}
function getErrorCode(error2) {
  if (typeof error2 !== "object" || error2 === null) return void 0;
  try {
    const code = error2.code;
    return typeof code === "string" && code.length > 0 ? code : void 0;
  } catch {
    return void 0;
  }
}
function getErrorArgument(error2) {
  if (typeof error2 !== "object" || error2 === null) return void 0;
  try {
    const argument = error2.argument;
    return typeof argument === "string" && argument.length > 0 ? argument : void 0;
  } catch {
    return void 0;
  }
}

// src/utils/validate.ts
var describeValue = (value) => {
  try {
    if (typeof value === "string") {
      const shown = value.length > 40 ? `${value.slice(0, 37)}...` : value;
      return JSON.stringify(shown);
    }
    if (typeof value === "bigint") return `${value}n`;
    if (typeof value === "object" && value !== null) return Array.isArray(value) ? "an array" : "an object";
    return String(value);
  } catch {
    return `a value of type ${typeof value}`;
  }
};
var assertFiniteNumber = (value, name) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new NumericTypeError(
      "ERR_INVALID_NUMBER",
      `${name} must be a finite number, received ${describeValue(value)}`
    );
  }
};
var assertInteger = (value, name) => {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new NumericTypeError(
      "ERR_NOT_INTEGER",
      `${name} must be an integer, received ${describeValue(value)}`
    );
  }
};
var assertArray = (value, name) => {
  if (!Array.isArray(value)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an array, received ${describeValue(value)}`);
  }
};
var assertFunction = (value, name) => {
  if (typeof value !== "function") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a function, received ${describeValue(value)}`);
  }
};
var assertObject = (value, name) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an object, received ${describeValue(value)}`);
  }
};
function assertString(value, name) {
  if (typeof value !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a string, received ${describeValue(value)}`);
  }
}
function assertBoolean(value, name) {
  if (typeof value !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a boolean, received ${describeValue(value)}`);
  }
}
function assertAbortSignal(signal) {
  if (signal === void 0) return void 0;
  if (!signal || typeof signal !== "object" || typeof signal.aborted !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.signal must be an AbortSignal, received ${describeValue(signal)}`);
  }
  return signal;
}

// src/utils/compare.ts
var defaultCompare = (a, b) => {
  if (a < b) return -1;
  if (a > b) return 1;
  if (typeof a === "number" && Number.isNaN(a) || typeof b === "number" && Number.isNaN(b)) {
    throw new NumericTypeError(
      "ERR_INVALID_NUMBER",
      "Cannot order NaN; remove it from the array or pass a compareFn"
    );
  }
  return 0;
};

// src/utils/decimal.ts
var MAX_EXPONENT = 3e5;
var ROUND_UP = 0;
var ROUND_DOWN = 1;
var ROUND_CEIL = 2;
var ROUND_FLOOR = 3;
var ROUND_HALF_UP = 4;
var ROUND_HALF_DOWN = 5;
var ROUND_HALF_EVEN = 6;
var SMALL_POWERS = /* @__PURE__ */ (() => {
  const powers = [];
  for (let i = 0, p = 1n; i <= 64; i++, p *= 10n) powers.push(p);
  return powers;
})();
var pow10 = (n) => {
  const cached2 = SMALL_POWERS[n];
  return cached2 !== void 0 ? cached2 : 10n ** BigInt(n);
};
var CHUNK = 2048;
var CHUNK_POWERS = [];
var chunkPower = (level) => CHUNK_POWERS[level] ?? (CHUNK_POWERS[level] = level === 0 ? 10n ** BigInt(CHUNK) : chunkPower(level - 1) ** 2n);
var paddedDigits = (n, level) => {
  if (level === 0) return n.toString().padStart(CHUNK, "0");
  const half = chunkPower(level - 1);
  const high = n / half;
  return paddedDigits(high, level - 1) + paddedDigits(n - high * half, level - 1);
};
var digitsOf = (n) => {
  if (n < chunkPower(0)) return n.toString();
  const bound = Math.ceil(n.toString(16).length * 4 * Math.LOG10E * Math.LN2) + 1;
  let level = 1;
  while (CHUNK << level < bound) level++;
  return paddedDigits(n, level).replace(/^0+/, "");
};
var parseDigits = (digits) => {
  if (digits.length <= CHUNK) return BigInt(digits);
  let level = 0;
  while (CHUNK << level + 1 < digits.length) level++;
  const split = digits.length - (CHUNK << level);
  return parseDigits(digits.slice(0, split)) * chunkPower(level) + parseDigits(digits.slice(split));
};
var MAX_SAFE = 9007199254740991n;
var POW10_NUM = [
  1,
  10,
  100,
  1e3,
  1e4,
  1e5,
  1e6,
  1e7,
  1e8,
  1e9,
  1e10,
  1e11,
  1e12,
  1e13,
  1e14,
  1e15,
  1e16,
  1e17,
  1e18,
  1e19,
  1e20,
  1e21,
  1e22
];
var digitCount = (n) => n <= MAX_SAFE ? String(Number(n)).length : digitsOf(n).length;
var divRound = (n, d, negative, mode) => {
  const q = n / d;
  const r = n - q * d;
  if (r === 0n) return q;
  switch (mode) {
    case ROUND_UP:
      return q + 1n;
    case ROUND_DOWN:
      return q;
    case ROUND_CEIL:
      return negative ? q : q + 1n;
    case ROUND_FLOOR:
      return negative ? q + 1n : q;
    default: {
      const twice = r * 2n;
      if (twice > d) return q + 1n;
      if (twice < d) return q;
      if (mode === ROUND_HALF_UP) return q + 1n;
      if (mode === ROUND_HALF_DOWN) return q;
      return q % 2n === 1n ? q + 1n : q;
    }
  }
};
var NUMBER_PATTERN = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
var Decimal = class _Decimal {
  constructor(value) {
    /** @internal magnitude, always >= 0 */
    this.c = 0n;
    /** @internal power-of-ten exponent applied to `c` */
    this.x = 0;
    /** @internal sign; true for negatives and for -0 */
    this.neg = false;
    /** @internal false for the result of an overflow or an undefined operation */
    this.fin = true;
    if (value instanceof _Decimal) {
      this.c = value.c;
      this.x = value.x;
      this.neg = value.neg;
      this.fin = value.fin;
      return;
    }
    if (typeof value === "bigint") {
      this.neg = value < 0n;
      this.c = this.neg ? -value : value;
      this.settle();
      return;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        this.fin = false;
        this.neg = value < 0;
        return;
      }
      if (value === 0) {
        this.neg = Object.is(value, -0);
        return;
      }
      if (Number.isSafeInteger(value)) {
        this.neg = value < 0;
        this.c = BigInt(this.neg ? -value : value);
        return;
      }
      value = String(value);
    }
    if (typeof value === "string" && value.length > 0 && value.length <= 24) {
      const len = value.length;
      let i = 0;
      const first2 = value.charCodeAt(0);
      let neg = false;
      if (first2 === 45) {
        neg = true;
        i = 1;
      } else if (first2 === 43) {
        i = 1;
      }
      let dot = -1;
      let valid = i < len;
      let hasDigit = false;
      for (let j = i; j < len; j++) {
        const ch = value.charCodeAt(j);
        if (ch >= 48 && ch <= 57) {
          hasDigit = true;
        } else if (ch === 46 && dot === -1) {
          dot = j;
        } else {
          valid = false;
          break;
        }
      }
      if (valid && hasDigit) {
        this.neg = neg;
        let digits2 = dot === -1 ? value.slice(i) : value.slice(i, dot) + value.slice(dot + 1);
        let exp2 = dot === -1 ? 0 : -(len - dot - 1);
        let end2 = digits2.length;
        while (end2 > 1 && digits2.charCodeAt(end2 - 1) === 48) end2--;
        exp2 += digits2.length - end2;
        if (end2 < digits2.length) digits2 = digits2.slice(0, end2);
        this.c = BigInt(digits2);
        this.x = this.c === 0n ? 0 : exp2;
        return;
      }
    }
    const match = NUMBER_PATTERN.exec(value);
    if (!match || match[2] === "" && !match[3]) throw new SyntaxError(`Invalid decimal: ${String(value).slice(0, 40)}`);
    const [, sign3, whole, fraction = "", exponent] = match;
    this.neg = sign3 === "-";
    const digits = whole + fraction;
    let exp = (exponent === void 0 ? 0 : Number(exponent)) - fraction.length;
    let end = digits.length;
    while (end > 0 && digits.charCodeAt(end - 1) === 48) end--;
    let start = 0;
    while (start < end && digits.charCodeAt(start) === 48) start++;
    if (start === end) {
      this.c = 0n;
      this.x = 0;
      return;
    }
    exp += digits.length - end;
    const leadExp = end - start - 1 + exp;
    if (leadExp > MAX_EXPONENT) {
      this.fin = false;
      this.c = 0n;
      this.x = 0;
      return;
    }
    if (leadExp < -MAX_EXPONENT) {
      this.c = 0n;
      this.x = 0;
      return;
    }
    this.c = parseDigits(start === 0 && end === digits.length ? digits : digits.slice(start, end));
    this.x = exp;
    this.exponentCache = leadExp;
  }
  /** Apply the overflow/underflow limits and normalize zero. */
  settle() {
    if (this.c === 0n) {
      this.x = 0;
      return;
    }
    if (this.c <= MAX_SAFE && this.x >= -299980 && this.x <= 299980) return;
    const e = this.e;
    if (e > MAX_EXPONENT) {
      this.fin = false;
      this.c = 0n;
      this.x = 0;
    } else if (e < -MAX_EXPONENT) {
      this.c = 0n;
      this.x = 0;
    }
  }
  /** @internal build from parts, without parsing */
  static from(neg, c, x) {
    const result = new _Decimal(0);
    result.neg = neg;
    result.c = c;
    result.x = x;
    result.settle();
    return result;
  }
  /** @internal */
  static nonFinite(neg) {
    const result = new _Decimal(0);
    result.fin = false;
    result.neg = neg;
    return result;
  }
  /** Exponent of the leading digit: 1 -> 0, 1234 -> 3, 0.012 -> -2. Zero reports 0. */
  get e() {
    if (this.c === 0n) return 0;
    return this.exponentCache ?? (this.exponentCache = digitCount(this.c) - 1 + this.x);
  }
  /** @internal same value without trailing zeros in the coefficient (cached) */
  trimmed() {
    if (this.trimmedCache) return this.trimmedCache;
    let end = 0;
    let digits = "";
    if (this.fin && this.c !== 0n && this.c % 10n === 0n) {
      digits = digitsOf(this.c);
      end = digits.length;
      while (digits.charCodeAt(end - 1) === 48) end--;
    }
    if (end === 0) return this.trimmedCache = this;
    const result = new _Decimal(0);
    result.neg = this.neg;
    result.c = parseDigits(digits.slice(0, end));
    result.x = this.x + digits.length - end;
    return this.trimmedCache = result;
  }
  /** @internal significant digits of the magnitude, without trailing zeros */
  digits() {
    return digitsOf(this.trimmed().c);
  }
  isFinite() {
    return this.fin;
  }
  isZero() {
    return this.fin && this.c === 0n;
  }
  /** True for negative values and for -0, like Math.sign's sign bit. */
  isNeg() {
    return this.neg;
  }
  isInteger() {
    if (!this.fin) return false;
    if (this.c === 0n) return true;
    return this.trimmed().x >= 0;
  }
  /** Number of digits after the decimal point once trailing zeros are dropped. */
  decimalPlaces() {
    if (!this.fin || this.c === 0n) return 0;
    const { x } = this.trimmed();
    return x < 0 ? -x : 0;
  }
  abs() {
    if (!this.neg) return this;
    return this.fin ? _Decimal.from(false, this.c, this.x) : _Decimal.nonFinite(false);
  }
  negated() {
    return this.fin ? _Decimal.from(!this.neg, this.c, this.x) : _Decimal.nonFinite(!this.neg);
  }
  add(other) {
    const o = other instanceof _Decimal ? other : new _Decimal(other);
    if (!this.fin || !o.fin) return _Decimal.nonFinite(this.neg);
    if (o.c === 0n) {
      if (this.c !== 0n) return this;
      return this.neg && o.neg ? this : new _Decimal(0);
    }
    if (this.c === 0n) return o;
    let a = this.c;
    let b = o.c;
    let x = this.x;
    if (this.x > o.x) {
      a *= pow10(this.x - o.x);
      x = o.x;
    } else if (o.x > this.x) {
      b *= pow10(o.x - this.x);
    }
    const sum = (this.neg ? -a : a) + (o.neg ? -b : b);
    if (sum === 0n) return new _Decimal(0);
    return _Decimal.from(sum < 0n, sum < 0n ? -sum : sum, x);
  }
  sub(other) {
    const o = other instanceof _Decimal ? other : new _Decimal(other);
    if (!this.fin || !o.fin) return _Decimal.nonFinite(this.neg);
    if (o.c === 0n) {
      if (this.c !== 0n) return this;
      return this.neg && !o.neg ? this : new _Decimal(0);
    }
    if (this.c === 0n) return _Decimal.from(!o.neg, o.c, o.x);
    let a = this.c;
    let b = o.c;
    let x = this.x;
    if (this.x > o.x) {
      a *= pow10(this.x - o.x);
      x = o.x;
    } else if (o.x > this.x) {
      b *= pow10(o.x - this.x);
    }
    const diff = (this.neg ? -a : a) - (o.neg ? -b : b);
    if (diff === 0n) return new _Decimal(0);
    return _Decimal.from(diff < 0n, diff < 0n ? -diff : diff, x);
  }
  mul(other) {
    const o = other instanceof _Decimal ? other : new _Decimal(other);
    if (!this.fin || !o.fin) return _Decimal.nonFinite(this.neg !== o.neg);
    return _Decimal.from(this.neg !== o.neg, this.c * o.c, this.x + o.x);
  }
  /**
   * Quotient rounded to `precision` significant digits in `mode`; exact quotients stay exact.
   * Dividing by zero yields a non-finite value.
   */
  div(other, precision, mode = ROUND_HALF_UP) {
    const o = other instanceof _Decimal ? other : new _Decimal(other);
    const negative = this.neg !== o.neg;
    if (!this.fin || !o.fin || o.c === 0n) return _Decimal.nonFinite(negative);
    if (this.c === 0n) return _Decimal.from(negative, 0n, 0);
    const shift = precision + 1 + digitCount(o.c) - digitCount(this.c);
    const numerator = shift > 0 ? this.c * pow10(shift) : this.c;
    const denominator = shift < 0 ? o.c * pow10(-shift) : o.c;
    const quotient = numerator / denominator;
    const exact = quotient * denominator === numerator;
    const drop2 = digitCount(quotient) - precision;
    const unit2 = pow10(drop2);
    let kept = quotient / unit2;
    const rest = quotient - kept * unit2;
    if (rest !== 0n || !exact) {
      const twice = rest * 2n;
      const up = mode === ROUND_UP ? true : mode === ROUND_DOWN ? false : mode === ROUND_CEIL ? !negative : mode === ROUND_FLOOR ? negative : twice > unit2 || twice === unit2 && (!exact || mode === ROUND_HALF_UP || mode === ROUND_HALF_EVEN && kept % 2n === 1n);
      if (up) kept += 1n;
    }
    return _Decimal.from(negative, kept, this.x - o.x - shift + drop2);
  }
  /** Remainder with the sign of the dividend (truncated division), exact. Zero divisor yields a non-finite value. */
  mod(other) {
    const o = other instanceof _Decimal ? other : new _Decimal(other);
    if (!this.fin || !o.fin || o.c === 0n) return _Decimal.nonFinite(this.neg);
    if (this.c === 0n) return this;
    let a = this.c;
    let b = o.c;
    let x = this.x;
    if (this.x > o.x) {
      a *= pow10(this.x - o.x);
      x = o.x;
    } else if (o.x > this.x) {
      b *= pow10(o.x - this.x);
    }
    const remainder = a % b;
    return _Decimal.from(this.neg, remainder, x);
  }
  /**
   * Integer power. Without `precision` the result is exact (and the exponent must not be negative).
   * With it, a result needing more than `precision` significant digits is correctly rounded half-up.
   */
  pow(exponent, precision) {
    if (!Number.isInteger(exponent)) throw codedRangeError("ERR_INVALID_ARG_VALUE", "pow exponent must be an integer");
    if (precision === void 0 && exponent < 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "pow needs a precision for a negative exponent");
    if (!this.fin) return _Decimal.nonFinite(this.neg);
    const negative = this.neg && exponent % 2 !== 0;
    if (exponent === 0) return new _Decimal(1);
    if (this.c === 0n) return exponent < 0 ? _Decimal.nonFinite(negative) : _Decimal.from(negative, 0n, 0);
    const base = this.trimmed();
    const times = Math.abs(exponent);
    if (precision === void 0) return _Decimal.from(negative, base.c ** BigInt(times), base.x * times);
    return powRounded(base, times, exponent < 0, negative, precision);
  }
  cmp(other) {
    const o = other instanceof _Decimal ? other : new _Decimal(other);
    if (!this.fin || !o.fin) {
      if (this.fin) return o.neg ? 1 : -1;
      if (o.fin) return this.neg ? -1 : 1;
      return this.neg === o.neg ? 0 : this.neg ? -1 : 1;
    }
    const zeroA = this.c === 0n;
    const zeroB = o.c === 0n;
    if (zeroA && zeroB) return 0;
    if (zeroA) return o.neg ? 1 : -1;
    if (zeroB) return this.neg ? -1 : 1;
    if (this.neg !== o.neg) return this.neg ? -1 : 1;
    const flip = this.neg ? -1 : 1;
    const ea = this.e;
    const eb = o.e;
    if (ea !== eb) return ea > eb ? flip : -flip;
    let a = this.c;
    let b = o.c;
    if (this.x > o.x) a *= pow10(this.x - o.x);
    else if (o.x > this.x) b *= pow10(o.x - this.x);
    return a === b ? 0 : a > b ? flip : -flip;
  }
  eq(other) {
    return this.cmp(other) === 0;
  }
  gt(other) {
    return this.cmp(other) === 1;
  }
  gte(other) {
    return this.cmp(other) >= 0;
  }
  lt(other) {
    return this.cmp(other) === -1;
  }
  /** Round to `places` digits after the decimal point in `mode` (default half-up). */
  toDecimalPlaces(places, mode = ROUND_HALF_UP) {
    if (!this.fin || this.c === 0n) return this;
    const drop2 = -places - this.x;
    if (drop2 <= 0) return this;
    const digits = digitCount(this.c);
    let rounded2;
    if (drop2 > digits + 1) {
      rounded2 = mode === ROUND_UP || mode === ROUND_CEIL && !this.neg || mode === ROUND_FLOOR && this.neg ? 1n : 0n;
    } else {
      rounded2 = divRound(this.c, pow10(drop2), this.neg, mode);
    }
    return _Decimal.from(this.neg, rounded2, this.x + drop2);
  }
  floor() {
    return this.toDecimalPlaces(0, ROUND_FLOOR);
  }
  ceil() {
    return this.toDecimalPlaces(0, ROUND_CEIL);
  }
  /** Integer value as a bigint; a fraction is truncated toward zero. Throws for non-finite values. */
  toBigInt() {
    if (!this.fin) throw codedRangeError("ERR_INVALID_ARG_VALUE", "Cannot convert a non-finite value to bigint");
    if (this.c === 0n) return 0n;
    const { c, x } = this.trimmed();
    const magnitude = x >= 0 ? c * pow10(x) : c / pow10(-x);
    return this.neg ? -magnitude : magnitude;
  }
  /** Plain decimal notation, never an exponent. Zero prints as "0" whatever its sign. */
  /** Square root of a non-negative finite value, rounded half-up to `precision` significant digits. */
  sqrt(precision) {
    if (!this.fin) return _Decimal.nonFinite(false);
    if (this.c === 0n) return _Decimal.from(this.neg, 0n, 0);
    const trimmed = this.trimmed();
    let c = trimmed.c;
    let x = trimmed.x;
    if (x % 2 !== 0) {
      c *= 10n;
      x -= 1;
    }
    const halfExp = x / 2;
    const cDigits = digitCount(c);
    const rootDigits = Math.ceil(cDigits / 2);
    if (rootDigits <= precision) {
      const shift = precision - rootDigits;
      const scaled = shift === 0 ? c : c * pow10(2 * shift);
      let root2 = isqrt(scaled);
      if (scaled - root2 * root2 > root2) root2 += 1n;
      return _Decimal.from(false, root2, halfExp - shift).trimmed();
    }
    const root = isqrt(c);
    return roundSignificant(_Decimal.from(false, root, halfExp), precision).trimmed();
  }
  toFixed() {
    if (!this.fin) return this.neg ? "-Infinity" : "Infinity";
    if (this.c === 0n) return "0";
    const sign3 = this.neg ? "-" : "";
    const { c, x } = this.trimmed();
    const digits = digitsOf(c);
    if (x >= 0) return sign3 + digits + "0".repeat(x);
    const point = digits.length + x;
    if (point > 0) return `${sign3}${digits.slice(0, point)}.${digits.slice(point)}`;
    return `${sign3}0.${"0".repeat(-point)}${digits}`;
  }
  /** The nearest double, `-0` for negative zero, ±Infinity beyond the double range. */
  toNumber() {
    if (!this.fin) return this.neg ? -Infinity : Infinity;
    if (this.c === 0n) return this.neg ? -0 : 0;
    if (this.c <= MAX_SAFE && this.x >= -22 && this.x <= 22) {
      const num = Number(this.c);
      const scaled = this.x === 0 ? num : this.x > 0 ? num * POW10_NUM[this.x] : num / POW10_NUM[-this.x];
      return this.neg ? -scaled : scaled;
    }
    const { c, x } = this.trimmed();
    return Number(`${this.neg ? "-" : ""}${c}e${x}`);
  }
  toString() {
    return this.toFixed();
  }
};
var isqrt = (n) => {
  if (n < 2n) return n;
  const bits = n.toString(16).length * 4;
  let x = 1n << BigInt(bits + 1 >> 1);
  for (; ; ) {
    const next = x + n / x >> 1n;
    if (next >= x) return x;
    x = next;
  }
};
var roundSignificant = (value, precision) => {
  const digits = digitCount(value.c);
  if (digits <= precision) return value;
  const drop2 = digits - precision;
  return Decimal.from(value.neg, divRound(value.c, pow10(drop2), value.neg, ROUND_HALF_UP), value.x + drop2);
};
var powRounded = (base, times, reciprocal, negative, precision) => {
  const one = new Decimal(1);
  const guard = String(times).length + 4;
  const errorFactor = BigInt(times) * 4n + 4n;
  for (let width = precision + guard; ; width *= 2) {
    let truncated = false;
    const shrink = (value) => {
      const exact = value.trimmed();
      const digits = digitCount(exact.c);
      if (digits <= width) return exact;
      truncated = true;
      const drop2 = digits - width;
      return Decimal.from(false, exact.c / pow10(drop2), exact.x + drop2);
    };
    let low = one;
    let square = Decimal.from(false, base.c, base.x);
    for (let n = times; n > 0; n = Math.floor(n / 2)) {
      if (n % 2 === 1) low = shrink(low.mul(square));
      if (n > 1) square = shrink(square.mul(square));
      if (!low.fin || !square.fin) return Decimal.nonFinite(negative);
    }
    const signed = (value) => Decimal.from(negative, value.c, value.x);
    if (!truncated) {
      if (!reciprocal) return signed(roundSignificant(low, precision));
      return signed(one.div(low, precision));
    }
    if (low.c === 0n) return reciprocal ? Decimal.nonFinite(negative) : signed(low);
    const high = Decimal.from(false, low.c + low.c * errorFactor / pow10(width - 1) + 2n, low.x);
    const lower = reciprocal ? one.div(high, precision) : roundSignificant(low, precision);
    const upper = reciprocal ? one.div(low, precision) : roundSignificant(high, precision);
    if (lower.cmp(upper) === 0 || width > precision * 8 + 400) return signed(lower);
  }
};

// src/utils/numeric.ts
var MAX_EXPONENT2 = MAX_EXPONENT;
var MAX_PRECISION = 1e4;
var DEFAULT_PRECISION = 40;
var MAX_DECIMALS = MAX_EXPONENT2;
var ExactDecimal = Decimal;
var NUMERIC_STRING = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
var MAX_STRING_LENGTH = 600100;
var maxBigInt;
var minBigInt;
var FAST_SAFE_BIGINT = 9007199254740991n;
var bigIntLimit = () => maxBigInt ?? (maxBigInt = 1n << 996578n);
var negBigIntLimit = () => minBigInt ?? (minBigInt = -bigIntLimit());
var invalidNumber = (name, value) => new NumericTypeError(
  "ERR_INVALID_NUMBER",
  `${name} must be a finite number, bigint or numeric string, received ${describeValue(value)}`
);
var overflowError = (what) => new NumericRangeError(
  "ERR_OVERFLOW",
  `${what} exceeds the supported magnitude of about 1e${MAX_EXPONENT2}`
);
var underflowError = (what) => new NumericRangeError(
  "ERR_UNDERFLOW",
  `${what} is smaller than the supported magnitude of about 1e-${MAX_EXPONENT2}`
);
var divisionByZero = (what = "Division by zero") => new NumericRangeError("ERR_DIVISION_BY_ZERO", what);
var outOfRange = (message) => new NumericRangeError("ERR_OUT_OF_RANGE", message);
var guardBigInt = (operation, what = "Result") => {
  try {
    return operation();
  } catch (error2) {
    if (error2 instanceof RangeError && !(error2 instanceof NumericRangeError) && !hasErrorCode(error2)) throw overflowError(what);
    throw error2;
  }
};
var checkBigInt = (value, what) => {
  if (value <= FAST_SAFE_BIGINT && value >= -FAST_SAFE_BIGINT) return value;
  if (value >= bigIntLimit() || value <= negBigIntLimit()) throw overflowError(what);
  return value;
};
var toDecimal = (value, name) => {
  switch (typeof value) {
    case "number":
      if (!Number.isFinite(value)) throw invalidNumber(name, value);
      return new Decimal(value);
    case "bigint":
      checkBigInt(value, name);
      return new Decimal(value);
    case "string": {
      if (!NUMERIC_STRING.test(value)) throw invalidNumber(name, value);
      if (value.length > MAX_STRING_LENGTH) throw overflowError(name);
      const decimal = guardBigInt(() => new Decimal(value), name);
      if (!decimal.isFinite()) throw overflowError(name);
      if (decimal.isZero() && /[1-9]/.test(value.split(/[eE]/, 1)[0] ?? "")) throw underflowError(name);
      return decimal;
    }
    default:
      throw invalidNumber(name, value);
  }
};
var kindOf = (...values) => {
  if (values.every((v) => typeof v === "number")) return "number";
  if (values.every((v) => typeof v === "bigint")) return "bigint";
  return "string";
};
var decimalToNumber = (value) => {
  if (!value.isFinite()) throw overflowError("Result");
  const result = value.toNumber();
  if (!Number.isFinite(result)) {
    throw new NumericRangeError(
      "ERR_OVERFLOW",
      "Result exceeds the largest representable number (1.7976931348623157e+308); pass bigint or numeric-string arguments for an exact result"
    );
  }
  if (result === 0) {
    if (!value.isZero()) {
      throw new NumericRangeError(
        "ERR_UNDERFLOW",
        "Result is too small to represent as a number (below 5e-324); pass bigint or numeric-string arguments for an exact result"
      );
    }
    return 0;
  }
  return result;
};
var decimalToString = (value) => {
  if (!value.isFinite()) throw overflowError("Result");
  return value.isZero() ? "0" : value.toFixed();
};
var decimalToBigInt = (value) => {
  if (!value.isFinite()) throw overflowError("Result");
  return value.toBigInt();
};
var bigIntToDecimal = (value) => new Decimal(value);
var resolvePrecision = (precision) => {
  if (precision === void 0) return DEFAULT_PRECISION;
  if (typeof precision !== "number" || !Number.isInteger(precision)) {
    throw new NumericTypeError("ERR_NOT_INTEGER", `precision must be an integer, received ${describeValue(precision)}`);
  }
  if (precision < 1 || precision > MAX_PRECISION) {
    throw outOfRange(`precision must be between 1 and ${MAX_PRECISION}`);
  }
  return precision;
};
var resolveDivideOptions = (options) => {
  assertObject(options, "options");
  return resolvePrecision(options.precision);
};
var log10Abs = (value) => {
  const digits = value.digits();
  return value.e + Math.log10(Number(`${digits[0]}.${digits.slice(1, 17)}`));
};
var divideDecimals = (a, b, precision) => {
  if (b.isZero()) throw divisionByZero();
  const result = a.div(b, precision);
  if (result.isZero() && !a.isZero()) throw underflowError("Result");
  return result;
};

// src/modules/math/aggregate.ts
var accumulate = (values) => {
  let fast = 0;
  let i = 0;
  for (; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== "number" || !Number.isFinite(v)) throw invalidNumber(`arr[${i}]`, v);
    if (Number.isSafeInteger(v) && Number.isSafeInteger(fast + v)) fast += v;
    else break;
  }
  if (i === values.length) return { fast };
  let exact = new ExactDecimal(fast);
  for (; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== "number" || !Number.isFinite(v)) throw invalidNumber(`arr[${i}]`, v);
    exact = exact.add(v);
  }
  return { exact };
};
function sumValueInArray(arr) {
  assertArray(arr, "arr");
  const total = accumulate(arr);
  return "fast" in total ? total.fast : decimalToNumber(total.exact);
}
function averageValueInArray(arr, options = {}) {
  assertArray(arr, "arr");
  const precision = resolveDivideOptions(options);
  if (arr.length === 0) return 0;
  const total = accumulate(arr);
  if ("fast" in total) {
    return total.fast % arr.length === 0 ? total.fast / arr.length : decimalToNumber(divideDecimals(new ExactDecimal(total.fast), new ExactDecimal(arr.length), precision));
  }
  return decimalToNumber(divideDecimals(total.exact, new ExactDecimal(arr.length), precision));
}
var parseAll = (values) => {
  assertArray(values, "values");
  return values.map((value, index) => toDecimal(value, `values[${index}]`));
};
var sumExact = (values) => {
  assertArray(values, "values");
  if (values.every((v) => typeof v === "bigint")) {
    let total2 = 0n;
    guardBigInt(() => {
      for (const v of values) total2 += checkBigInt(v, "values[]");
    });
    return bigIntToDecimal(checkBigInt(total2, "Result"));
  }
  let total = new ExactDecimal(0);
  values.forEach((value, index) => {
    total = total.add(toDecimal(value, `values[${index}]`));
  });
  return total;
};
function sumBig(values) {
  return decimalToString(sumExact(values));
}
function averageBig(values, options = {}) {
  const precision = resolveDivideOptions(options);
  assertArray(values, "values");
  if (values.length === 0) return "0";
  return decimalToString(divideDecimals(sumExact(values), new ExactDecimal(values.length), precision));
}
function median(values) {
  assertArray(values, "values");
  if (values.length === 0) return 0;
  values.forEach((value, index) => {
    if (typeof value !== "number" || !Number.isFinite(value)) throw invalidNumber(`values[${index}]`, value);
  });
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >> 1;
  const hi = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return hi === 0 ? 0 : hi;
  const lo = sorted[mid - 1] ?? 0;
  return decimalToNumber(new ExactDecimal(lo).add(hi).mul(0.5));
}
function medianBig(values) {
  const parsed = parseAll(values);
  if (parsed.length === 0) return "0";
  parsed.sort((a, b) => a.cmp(b));
  const mid = parsed.length >> 1;
  const hi = parsed[mid];
  if (hi === void 0) return "0";
  if (parsed.length % 2 === 1) return decimalToString(hi);
  const lo = parsed[mid - 1];
  if (lo === void 0) return decimalToString(hi);
  return decimalToString(lo.add(hi).mul(0.5));
}
function minBig(values) {
  assertArray(values, "values");
  if (values.length === 0) return void 0;
  let best = toDecimal(values[0], "values[0]");
  for (let i = 1; i < values.length; i++) {
    if (!(i in values)) throw invalidNumber(`values[${i}]`, void 0);
    const current = toDecimal(values[i], `values[${i}]`);
    if (current.cmp(best) < 0) best = current;
  }
  return decimalToString(best);
}
function maxBig(values) {
  assertArray(values, "values");
  if (values.length === 0) return void 0;
  let best = toDecimal(values[0], "values[0]");
  for (let i = 1; i < values.length; i++) {
    if (!(i in values)) throw invalidNumber(`values[${i}]`, void 0);
    const current = toDecimal(values[i], `values[${i}]`);
    if (current.cmp(best) > 0) best = current;
  }
  return decimalToString(best);
}

// src/modules/math/arithmetic.ts
var ROUNDING_MODES = {
  up: 0,
  down: 1,
  ceil: 2,
  floor: 3,
  "half-up": 4,
  "half-down": 5,
  "half-even": 6
};
var safe = (n) => Number.isSafeInteger(n);
var binary = (a, b, ops) => {
  if (typeof a === "number" && typeof b === "number") {
    if (!Number.isFinite(a)) throw invalidNumber("a", a);
    if (!Number.isFinite(b)) throw invalidNumber("b", b);
    const fast = ops.fast?.(a, b);
    if (fast !== void 0) return fast === 0 ? 0 : fast;
    return decimalToNumber(ops.decimal(toDecimal(a, "a"), toDecimal(b, "b")));
  }
  if (typeof a === "bigint" && typeof b === "bigint" && ops.bigint) {
    checkBigInt(a, "a");
    checkBigInt(b, "b");
    return checkBigInt(guardBigInt(() => ops.bigint(a, b)), "Result");
  }
  return decimalToString(ops.decimal(toDecimal(a, "a"), toDecimal(b, "b")));
};
var ADD_OPS = {
  fast: (x, y) => safe(x) && safe(y) && safe(x + y) ? x + y : void 0,
  bigint: (x, y) => x + y,
  decimal: (x, y) => x.add(y)
};
var SUB_OPS = {
  fast: (x, y) => safe(x) && safe(y) && safe(x - y) ? x - y : void 0,
  bigint: (x, y) => x - y,
  decimal: (x, y) => x.sub(y)
};
var MUL_OPS = {
  fast: (x, y) => safe(x) && safe(y) && safe(x * y) ? x * y : void 0,
  bigint: (x, y) => x * y,
  decimal: (x, y) => {
    const product2 = x.mul(y);
    if (product2.isZero() && !x.isZero() && !y.isZero()) throw underflowError("Result");
    return product2;
  }
};
function summary(a, b) {
  return binary(a, b, ADD_OPS);
}
function subtract(a, b) {
  return binary(a, b, SUB_OPS);
}
function multiply(a, b) {
  return binary(a, b, MUL_OPS);
}
function divide(a, b, options = {}) {
  const precision = resolveDivideOptions(options);
  return binary(a, b, {
    fast: (x, y) => {
      if (y === 0) throw divisionByZero();
      return safe(x) && safe(y) && x % y === 0 ? x / y : void 0;
    },
    decimal: (x, y) => divideDecimals(x, y, precision)
  });
}
function modulo(a, b) {
  return binary(a, b, {
    fast: (x, y) => {
      if (y === 0) throw divisionByZero("Modulo by zero");
      return safe(x) && safe(y) ? x % y : void 0;
    },
    bigint: (x, y) => {
      if (y === 0n) throw divisionByZero("Modulo by zero");
      return x % y;
    },
    decimal: (x, y) => {
      if (y.isZero()) throw divisionByZero("Modulo by zero");
      return x.mod(y);
    }
  });
}
function power(base, exponent, options = {}) {
  const kind = kindOf(base, exponent);
  const precision = resolveDivideOptions(options);
  const b = toDecimal(base, "base");
  const e = toDecimal(exponent, "exponent");
  if (!e.isInteger()) {
    throw new NumericTypeError("ERR_NOT_INTEGER", `exponent must be an integer, received ${describeValue(exponent)}`);
  }
  if (kind === "bigint" && e.isNeg()) {
    throw outOfRange("exponent must be non-negative when both arguments are bigint; pass numeric strings for negative exponents");
  }
  const emit = (value) => {
    if (value.isZero() && !b.isZero()) throw underflowError("Result");
    if (kind === "bigint") return checkBigInt(decimalToBigInt(value), "Result");
    return kind === "number" ? decimalToNumber(value) : decimalToString(value);
  };
  if (b.isZero()) {
    if (e.isNeg()) throw divisionByZero("Zero cannot be raised to a negative power");
    return emit(new ExactDecimal(e.isZero() ? 1 : 0));
  }
  if (b.abs().eq(1)) return emit(new ExactDecimal(b.isNeg() && e.mod(2).abs().eq(1) ? -1 : 1));
  if (e.isZero()) return emit(new ExactDecimal(1));
  const exp = e.toNumber();
  if (Math.abs(exp) * Math.abs(log10Abs(b)) > MAX_EXPONENT2 + 1) {
    const grows = log10Abs(b) > 0 === exp > 0;
    throw grows ? overflowError("Result") : underflowError("Result");
  }
  if (b.isInteger() && !e.isNeg()) {
    const exact = guardBigInt(() => b.toBigInt() ** e.toBigInt());
    return emit(bigIntToDecimal(exact));
  }
  return emit(b.pow(exp, precision));
}
function abs(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw invalidNumber("value", value);
    return Math.abs(value);
  }
  if (typeof value === "bigint") return value < 0n ? -checkBigInt(value, "value") : checkBigInt(value, "value");
  return decimalToString(toDecimal(value, "value").abs());
}
function percentage(value, total, options = {}) {
  const precision = resolveDivideOptions(options);
  const kind = kindOf(value, total);
  const v = toDecimal(value, "value");
  const t = toDecimal(total, "total");
  if (t.isZero()) return kind === "number" ? 0 : "0";
  const result = divideDecimals(v.mul(100), t, precision);
  return kind === "number" ? decimalToNumber(result) : decimalToString(result);
}
function round(value, decimals = 2, mode = "half-up") {
  assertInteger(decimals, "decimals");
  if (decimals < 0 || decimals > MAX_DECIMALS) {
    throw outOfRange(`decimals must be a non-negative integer no greater than ${MAX_DECIMALS}`);
  }
  const rounding = ROUNDING_MODES[mode];
  if (rounding === void 0 || !Object.prototype.hasOwnProperty.call(ROUNDING_MODES, mode)) {
    throw outOfRange(`mode must be one of ${Object.keys(ROUNDING_MODES).join(", ")}, received ${describeValue(mode)}`);
  }
  if (typeof value === "bigint") return checkBigInt(value, "value");
  const rounded2 = toDecimal(value, "value").toDecimalPlaces(decimals, rounding);
  return typeof value === "number" ? decimalToNumber(rounded2) : decimalToString(rounded2);
}
function clamp(value, min, max) {
  const kind = kindOf(value, min, max);
  const v = toDecimal(value, "value");
  const lo = toDecimal(min, "min");
  const hi = toDecimal(max, "max");
  if (lo.gt(hi)) throw outOfRange("min must be less than or equal to max");
  if (kind === "bigint") return value < min ? min : value > max ? max : value;
  const chosen = v.lt(lo) ? lo : v.gt(hi) ? hi : v;
  return kind === "number" ? decimalToNumber(chosen) : decimalToString(chosen);
}
function compareNumbers(a, b) {
  if (typeof a === "number" && typeof b === "number") {
    if (!Number.isFinite(a)) throw invalidNumber("a", a);
    if (!Number.isFinite(b)) throw invalidNumber("b", b);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "bigint" && typeof b === "bigint") return a < b ? -1 : a > b ? 1 : 0;
  return toDecimal(a, "a").cmp(toDecimal(b, "b"));
}
function isNumeric(value) {
  try {
    toDecimal(value, "value");
    return true;
  } catch {
    return false;
  }
}
function toDecimalString(value) {
  return decimalToString(toDecimal(value, "value"));
}
var ONE_PERCENT_FACTOR = /* @__PURE__ */ new ExactDecimal("0.01");
var ONE_BPS_FACTOR = /* @__PURE__ */ new ExactDecimal("0.0001");
function percentToRate(percent) {
  return decimalToString(toDecimal(percent, "percent").mul(ONE_PERCENT_FACTOR));
}
function rateToPercent(rate) {
  return decimalToString(toDecimal(rate, "rate").mul(100));
}
function basisPointsToRate(bps) {
  return decimalToString(toDecimal(bps, "bps").mul(ONE_BPS_FACTOR));
}
function rateToBasisPoints(rate) {
  return decimalToString(toDecimal(rate, "rate").mul(1e4));
}
function percentageChange(from, to, options = {}) {
  const precision = resolveDivideOptions(options);
  const start = toDecimal(from, "from");
  const end = toDecimal(to, "to");
  if (start.isZero()) {
    throw divisionByZero("from must not be zero for percentageChange");
  }
  return decimalToString(
    guardBigInt(() => end.sub(start).mul(100).div(start.abs(), precision))
  );
}
function sqrt(value, options = {}) {
  const precision = resolveDivideOptions(options);
  const d = toDecimal(value, "value");
  if (d.isNeg() && !d.isZero()) {
    throw outOfRange(`value must be non-negative for sqrt, received ${describeValue(value)}`);
  }
  if (d.isZero()) return typeof value === "number" ? 0 : "0";
  const result = guardBigInt(() => d.sqrt(precision));
  return typeof value === "number" ? decimalToNumber(result) : decimalToString(result);
}
function sign(value) {
  const d = toDecimal(value, "value");
  if (d.isZero()) return 0;
  return d.isNeg() ? -1 : 1;
}

// src/modules/array/python.ts
function assertReadonlyArray(value, name) {
  if (!Array.isArray(value)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an array, received ${describeValue(value)}`);
}
var assertCount = (count, name) => {
  assertInteger(count, name);
  if (count < 0) throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be a non-negative integer, received ${describeValue(count)}`);
};
function sort(array, compareFn = defaultCompare) {
  assertReadonlyArray(array, "array");
  assertFunction(compareFn, "compareFn");
  return [...array].sort(compareFn);
}
function enumerate(array, startIndex = 0) {
  assertReadonlyArray(array, "array");
  assertInteger(startIndex, "startIndex");
  return array.map((item, index) => [startIndex + index, item]);
}
function take(array, count) {
  assertReadonlyArray(array, "array");
  assertCount(count, "count");
  return array.slice(0, count);
}
function drop(array, count) {
  assertReadonlyArray(array, "array");
  assertCount(count, "count");
  return array.slice(count);
}
function first(array) {
  assertReadonlyArray(array, "array");
  return array[0];
}
function last(array) {
  assertReadonlyArray(array, "array");
  return array[array.length - 1];
}
function minBy(array, selector, compareFn = defaultCompare) {
  assertReadonlyArray(array, "array");
  assertFunction(selector, "selector");
  assertFunction(compareFn, "compareFn");
  let selected;
  let selectedValue;
  array.forEach((item, index) => {
    const value = selector(item, index);
    if (selected === void 0 || compareFn(value, selectedValue) < 0) {
      selected = item;
      selectedValue = value;
    }
  });
  return selected;
}
function maxBy(array, selector, compareFn = defaultCompare) {
  assertReadonlyArray(array, "array");
  assertFunction(selector, "selector");
  assertFunction(compareFn, "compareFn");
  let selected;
  let selectedValue;
  array.forEach((item, index) => {
    const value = selector(item, index);
    if (selected === void 0 || compareFn(value, selectedValue) > 0) {
      selected = item;
      selectedValue = value;
    }
  });
  return selected;
}
function sumBy(array, selector) {
  assertReadonlyArray(array, "array");
  assertFunction(selector, "selector");
  let total = 0;
  let hasValue = false;
  array.forEach((item, index) => {
    const value = selector(item, index);
    if (!hasValue) {
      total = typeof value === "number" ? summary(value, 0) : typeof value === "bigint" ? summary(value, 0n) : toDecimalString(value);
      hasValue = true;
    } else {
      total = summary(total, value);
    }
  });
  return total;
}

// src/modules/array/index.ts
var findMin = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  if (arr.length === 0) return void 0;
  return arr.reduce(
    (min, current) => compareFn(current, min) < 0 ? current : min
  );
};
var findMax = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  if (arr.length === 0) return void 0;
  return arr.reduce(
    (max, current) => compareFn(current, max) > 0 ? current : max
  );
};

// src/utils/intl-cache.ts
var CACHE_LIMIT = 64;
var cacheKey = (locale, options) => {
  const plainLocale = locale === void 0 || typeof locale === "string" || Array.isArray(locale) && locale.every((item) => typeof item === "string");
  if (!plainLocale) return void 0;
  try {
    return JSON.stringify([locale ?? null, options]);
  } catch {
    return void 0;
  }
};
var makeBucket = () => ({ map: /* @__PURE__ */ new Map(), lastKey: void 0 });
var cached = (bucket, key, create) => {
  if (key === void 0) return create();
  const { map } = bucket;
  const hit = map.get(key);
  if (hit !== void 0) {
    if (bucket.lastKey !== key) {
      map.delete(key);
      map.set(key, hit);
      bucket.lastKey = key;
    }
    return hit;
  }
  const created = create();
  map.set(key, created);
  bucket.lastKey = key;
  if (map.size > CACHE_LIMIT) {
    map.delete(map.keys().next().value);
  }
  return created;
};
var numberCache = /* @__PURE__ */ makeBucket();
var dateCache = /* @__PURE__ */ makeBucket();
var displayNamesCache = /* @__PURE__ */ makeBucket();
var getNumberFormat = (locale, options) => cached(numberCache, cacheKey(locale, options), () => new Intl.NumberFormat(locale, options));
var getDateTimeFormat = (locale, options) => cached(dateCache, cacheKey(locale, options), () => new Intl.DateTimeFormat(locale, options));
var getDisplayNames = (locale, options) => cached(displayNamesCache, cacheKey(locale, options), () => new Intl.DisplayNames(locale, options));

// src/utils/intl.ts
var exactStrings;
var supportsExactStrings = () => exactStrings ?? (exactStrings = (() => {
  try {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
      "12345678901234567890"
    ) === "12,345,678,901,234,567,890";
  } catch {
    return false;
  }
})());
var toIntlNumber = (value, name) => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw invalidNumber(name, value);
    return value;
  }
  const decimal = toDecimal(value, name);
  if (typeof value === "bigint" || supportsExactStrings()) return value;
  const asNumber = Number(value);
  if (!Number.isFinite(asNumber) || !new ExactDecimal(asNumber).eq(decimal)) {
    throw new NumericRangeError(
      "ERR_PRECISION_LOSS",
      `${name} cannot be formatted exactly on this runtime (needs Intl.NumberFormat v3, Node 20+); received ${String(value).slice(0, 40)}`
    );
  }
  return asNumber;
};
var toCanonicalIntlNumber = (canonicalDecimal, name) => {
  if (supportsExactStrings()) return canonicalDecimal;
  return toIntlNumber(canonicalDecimal, name);
};

// src/modules/formatter/number.ts
var formatWith = (value, locale, options) => getNumberFormat(locale, options).format(toIntlNumber(value, "value"));
function formatCompactNumber(value, locale = "en-US", options = {}) {
  assertObject(options, "options");
  return formatWith(value, locale, { maximumFractionDigits: 1, ...options, notation: "compact" });
}
function formatPercent(value, locale = "en-US", options = {}) {
  assertObject(options, "options");
  return formatWith(value, locale, { maximumFractionDigits: 2, ...options, style: "percent" });
}
function formatCurrency(value, currency, locale = "en-US", options = {}) {
  assertObject(options, "options");
  const code = normalizeCurrency(currency);
  return formatWith(value, locale, { ...options, style: "currency", currency: code });
}
function normalizeCurrency(currency) {
  if (typeof currency !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `currency must be a string, received ${describeValue(currency)}`);
  if (!/^[a-z]{3}$/i.test(currency)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `currency must be a three-letter ISO 4217 code, received ${describeValue(currency)}`);
  return currency.toUpperCase();
}
function formatUnit(value, unit2, locale = "en-US", options = {}) {
  assertObject(options, "options");
  return formatWith(value, locale, { ...options, style: "unit", unit: unit2 });
}
var SI_UNITS = ["B", "kB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB", "RB", "QB"];
var IEC_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB", "ZiB", "YiB"];
var unitThresholds = /* @__PURE__ */ new Map();
var unitFactors = /* @__PURE__ */ new Map();
var unitTable = (base, count) => {
  let thresholds = unitThresholds.get(base);
  let factors2 = unitFactors.get(base);
  if (!thresholds || !factors2) {
    thresholds = [];
    factors2 = [];
    for (let k = 0; k < count; k++) {
      thresholds.push(new ExactDecimal(base).pow(k));
      factors2.push(
        base === 1e3 ? new ExactDecimal(`1e-${3 * k}`) : new ExactDecimal(5).pow(10 * k).mul(new ExactDecimal(`1e-${10 * k}`))
      );
    }
    unitThresholds.set(base, thresholds);
    unitFactors.set(base, factors2);
  }
  return { thresholds, factors: factors2 };
};
function formatBytes(value, options = {}) {
  assertObject(options, "options");
  const { base = 1e3, decimals = 2, locale = "en-US" } = options;
  const bytes = toDecimal(value, "value");
  if (bytes.isNeg() && !bytes.isZero()) throw outOfRange("value must be non-negative");
  if (base !== 1e3 && base !== 1024) throw outOfRange("base must be 1000 or 1024");
  assertInteger(decimals, "decimals");
  if (decimals < 0 || decimals > 20) throw outOfRange("decimals must be between 0 and 20");
  const units = base === 1e3 ? SI_UNITS : IEC_UNITS;
  const last2 = units.length - 1;
  const { thresholds, factors: factors2 } = unitTable(base, units.length);
  let index = 0;
  while (index < last2) {
    const nextThreshold = thresholds[index + 1];
    if (nextThreshold === void 0 || !bytes.gte(nextThreshold)) break;
    index++;
  }
  const factor = factors2[index];
  let rounded2 = (factor ? bytes.mul(factor) : bytes).toDecimalPlaces(decimals, ROUND_HALF_UP);
  if (index < last2 && rounded2.gte(base)) {
    index++;
    const promotedFactor = factors2[index];
    rounded2 = (promotedFactor ? bytes.mul(promotedFactor) : bytes).toDecimalPlaces(decimals, ROUND_HALF_UP);
  }
  const text = getNumberFormat(locale, { maximumFractionDigits: decimals }).format(
    toIntlNumber(rounded2.toFixed(), "value")
  );
  return `${text} ${units[index] ?? "B"}`;
}
var splitByteSize = (text) => {
  const input = text.trim();
  let at = input[0] === "+" ? 1 : 0;
  const isDigit = (index) => {
    const ch = input[index];
    return ch !== void 0 && ch >= "0" && ch <= "9";
  };
  const start = at;
  while (isDigit(at)) at++;
  let digits = at - start;
  if (input[at] === ".") {
    const fraction = ++at;
    while (isDigit(at)) at++;
    digits += at - fraction;
  }
  if (digits === 0) return void 0;
  if (input[at] === "e" || input[at] === "E") {
    let end = at + 1;
    if (input[end] === "+" || input[end] === "-") end++;
    const exponent = end;
    while (isDigit(end)) end++;
    if (end > exponent) at = end;
  }
  const numberEnd = at;
  while (at < input.length && /\s/.test(input.charAt(at))) at++;
  const unitStart = at;
  while (at < input.length && /[a-z]/i.test(input.charAt(at))) at++;
  if (at !== input.length) return void 0;
  return [input.slice(0, numberEnd), input.slice(unitStart)];
};
function parseBytes(text, options = {}) {
  assertObject(options, "options");
  const { base = 1e3, bigint = false } = options;
  if (typeof text !== "string") {
    throw new NumericTypeError("ERR_INVALID_FORMAT", `text must be a string, received ${describeValue(text)}`);
  }
  if (base !== 1e3 && base !== 1024) throw outOfRange("base must be 1000 or 1024");
  const invalid2 = () => {
    throw new NumericTypeError("ERR_INVALID_FORMAT", `Cannot read ${describeValue(text)} as a size such as "1.5 GB" or "512 KiB"`);
  };
  const match = splitByteSize(text);
  if (!match) return invalid2();
  const unit2 = /^(?:b|([kmgtpezyrq])(i?)b)?$/.exec(match[1].toLowerCase());
  const prefix = unit2?.[1];
  const binaryFlag = unit2?.[2];
  if (!unit2 || binaryFlag && prefix !== void 0 && "rq".includes(prefix)) return invalid2();
  const power2 = prefix ? "kmgtpezyrq".indexOf(prefix) + 1 : 0;
  const bytes = new ExactDecimal(match[0]).mul(new ExactDecimal(binaryFlag ? 1024 : base).pow(power2)).toDecimalPlaces(0);
  if (!bytes.isFinite()) throw overflowError("Size");
  const exact = bytes.toBigInt();
  if (bigint) return exact;
  if (exact > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new NumericRangeError("ERR_OVERFLOW", "Size exceeds Number.MAX_SAFE_INTEGER; pass { bigint: true } for an exact result");
  }
  return Number(exact);
}

// src/utils/segmenter.ts
var graphemeSegmenter;
var wordSegmenter;
function getGraphemeSegmenter() {
  return graphemeSegmenter ?? (graphemeSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" }));
}
function getWordSegmenter() {
  return wordSegmenter ?? (wordSegmenter = new Intl.Segmenter("en", { granularity: "word" }));
}
var CHUNK2 = 1024;
function splitGraphemes(text) {
  const segmenter = getGraphemeSegmenter();
  const graphemes2 = [];
  let start = 0;
  let size = CHUNK2;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length && (text.charCodeAt(end - 1) & 64512) === 55296) end++;
    const parts = Array.from(segmenter.segment(text.slice(start, end)), (part) => part.segment);
    if (end < text.length) {
      const last2 = parts.pop();
      if (parts.length === 0) {
        size *= 2;
        continue;
      }
      end -= last2.length;
    }
    for (const part of parts) graphemes2.push(part);
    start = end;
    size = CHUNK2;
  }
  return graphemes2;
}
var isExtraHardWordSeparator = (code) => code === 13 || code === 33 || code === 59 || code === 63 || code === 124 || code === 12288 || code === 12289 || code === 12290 || code >= 12296 && code <= 12305 || code === 65281 || code === 65288 || code === 65289 || code === 65292 || code === 65307 || code === 65311;
function* wordChunks(text) {
  let start = 0;
  for (let i = CHUNK2; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const comma = code === 44 && /[A-Za-z]/.test(text.charAt(i - 1)) && /[A-Za-z]/.test(text.charAt(i + 1));
    if (!comma && code !== 32 && code !== 10 && code !== 9 && code !== 160 && code !== 47 && !isExtraHardWordSeparator(code)) continue;
    yield text.slice(start, i + 1);
    start = i + 1;
    i += CHUNK2;
  }
  yield text.slice(start);
}

// src/modules/formatter/text.ts
var PRINTABLE_ASCII = /^[\x20-\x7E]*$/;
function graphemes(text, name = "text") {
  assertString(text, name);
  if (text.length === 0) return [];
  if (PRINTABLE_ASCII.test(text)) return text.split("");
  return splitGraphemes(text);
}
function assertLength(value, name) {
  if (!Number.isSafeInteger(value)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a safe integer, received ${describeValue(value)}`);
  if (value < 0) throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be non-negative, received ${describeValue(value)}`);
}
function truncateText(text, maxLength, options = {}) {
  const chars = graphemes(text);
  assertLength(maxLength, "maxLength");
  assertObject(options, "options");
  const { ellipsis = "...", preserveWords = false } = options;
  const marker = graphemes(ellipsis, "options.ellipsis");
  if (chars.length <= maxLength) return text;
  if (marker.length >= maxLength) return marker.slice(0, maxLength).join("");
  const length = maxLength - marker.length;
  let prefix = chars.slice(0, length).join("");
  if (preserveWords && !/\s/u.test(chars[length] ?? "")) {
    let end = prefix.length;
    while (end > 0 && !/\s/u.test(prefix.charAt(end - 1))) end--;
    if (end > 0) prefix = prefix.slice(0, end);
  }
  return (preserveWords ? prefix.trimEnd() : prefix) + ellipsis;
}
function shortenString(text, options = {}) {
  const chars = graphemes(text);
  assertObject(options, "options");
  const { startLength = 4, endLength = 4, separator = "..." } = options;
  assertLength(startLength, "startLength");
  assertLength(endLength, "endLength");
  const marker = graphemes(separator, "options.separator");
  if (chars.length <= startLength + endLength + marker.length) return text;
  return chars.slice(0, startLength).join("") + separator + (endLength === 0 ? "" : chars.slice(-endLength).join(""));
}
function normalizeWhitespace(text) {
  assertString(text, "text");
  return text.trim().replace(/\s+/gu, " ");
}
var LATIN_MARKS = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;
var TRANSLITERATIONS = {
  "\u0111": "d",
  "\u0110": "D",
  "\xF0": "d",
  "\xD0": "D",
  "\xF8": "o",
  "\xD8": "O",
  "\u0142": "l",
  "\u0141": "L",
  "\u0127": "h",
  "\u0126": "H",
  "\u0131": "i",
  "\xDF": "ss",
  "\u1E9E": "SS",
  "\xE6": "ae",
  "\xC6": "AE",
  "\u0153": "oe",
  "\u0152": "OE",
  "\xFE": "th",
  "\xDE": "Th"
};
var TRANSLITERATION_PATTERN = /[đĐðÐøØłŁħĦıßẞæÆœŒþÞ]/g;
function removeDiacritics(text) {
  assertString(text, "text");
  return text.normalize("NFD").replace(LATIN_MARKS, "").normalize("NFC").replace(TRANSLITERATION_PATTERN, (char) => TRANSLITERATIONS[char] ?? char);
}
function slugify(text) {
  const slug = removeDiacritics(text).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-");
  const start = slug.charCodeAt(0) === 45 ? 1 : 0;
  const end = slug.length > start && slug.charCodeAt(slug.length - 1) === 45 ? slug.length - 1 : slug.length;
  return start === 0 && end === slug.length ? slug : slug.slice(start, end);
}
function capitalize(text, locale) {
  assertString(text, "text");
  if (!text) return "";
  if (locale === void 0) {
    const c0 = text.charCodeAt(0);
    if (c0 >= 32 && c0 <= 126 && c0 !== 105 && (text.length === 1 || text.charCodeAt(1) >= 32 && text.charCodeAt(1) <= 126)) {
      return c0 >= 97 && c0 <= 122 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
    }
  }
  const first2 = getGraphemeSegmenter().segment(text).containing(0).segment;
  return first2.toLocaleUpperCase(locale) + text.slice(first2.length);
}
function maskString(text, options = {}) {
  const chars = graphemes(text);
  assertObject(options, "options");
  const { visibleStart = 0, visibleEnd = 4, mask = "*" } = options;
  assertLength(visibleStart, "visibleStart");
  assertLength(visibleEnd, "visibleEnd");
  if (graphemes(mask, "options.mask").length !== 1) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.mask must contain exactly one grapheme, received ${describeValue(mask)}`);
  }
  return chars.map(
    (char, index) => index < visibleStart || index >= chars.length - visibleEnd ? char : mask
  ).join("");
}
function escapeRegExp(text) {
  assertString(text, "text");
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/-/g, "\\x2d");
}

// src/modules/formatter/country-currencies.ts
var SUPPORTED_CURRENCY_CODES = "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG";
var COUNTRY_CURRENCY_PACK = "AC:SHP AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL BS:BSD BT:BTN|INR BV:NOK BW:BWP BY:BYN BZ:BZD CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CW:XCG CX:AUD CY:EUR CZ:CZK DE:EUR DG:USD DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EA:EUR EC:USD EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB EU:EUR FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GS:GBP GT:GTQ GU:USD GW:XOF GY:GYD HK:HKD HM:AUD HN:HNL HR:EUR HT:HTG|USD HU:HUF IC:EUR ID:IDR IE:EUR IL:ILS IM:GBP IN:INR IO:USD IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:ZAR|LSL LT:EUR LU:EUR LV:EUR LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD|ZAR NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR NR:AUD NU:NZD NZ:NZD OM:OMR PA:PAB|USD PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PN:NZD PR:USD PS:ILS|JOD PT:EUR PW:USD PY:PYG QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SH:SHP SI:EUR SJ:NOK SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:XCG SY:SYP SZ:SZL TA:GBP TC:USD TD:XAF TF:EUR TG:XOF TH:THB TJ:TJS TK:NZD TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX UM:USD US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND VU:VUV WF:XPF WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG|USD";
var supportedCurrencySet;
var countryCurrencyMap;
function getCountryCurrencyCodes(regionCode) {
  if (!countryCurrencyMap) {
    countryCurrencyMap = /* @__PURE__ */ new Map();
    const entries = COUNTRY_CURRENCY_PACK.split(" ");
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      countryCurrencyMap.set(entry.slice(0, 2), entry.slice(3).split("|"));
    }
  }
  return countryCurrencyMap.get(regionCode);
}
function isSupportedCurrency(code) {
  if (!supportedCurrencySet) {
    supportedCurrencySet = new Set(SUPPORTED_CURRENCY_CODES.split(" "));
  }
  return supportedCurrencySet.has(code);
}

// src/modules/formatter/currency.ts
var SYMBOL_CACHE_LIMIT = 64;
var symbolCache = /* @__PURE__ */ new Map();
var nameCache = /* @__PURE__ */ new Map();
function getCountryCurrencies(countryCode) {
  if (typeof countryCode !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `countryCode must be a string, received ${describeValue(countryCode)}`);
  if (!/^[a-z]{2}$/i.test(countryCode)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `countryCode must be a two-letter region code, received ${describeValue(countryCode)}`);
  return [...getCountryCurrencyCodes(countryCode.toUpperCase()) ?? []];
}
function getCurrencySymbol(currency, locale = "en-US", display = "symbol") {
  const code = normalizeCurrency(currency);
  const cacheKey2 = typeof locale === "string" && typeof display === "string" ? `${locale}\0${code}\0${display}` : void 0;
  if (cacheKey2 !== void 0) {
    const cached2 = symbolCache.get(cacheKey2);
    if (cached2 !== void 0) {
      symbolCache.delete(cacheKey2);
      symbolCache.set(cacheKey2, cached2);
      return cached2;
    }
  }
  const symbol = getNumberFormat(locale, {
    style: "currency",
    currency: code,
    currencyDisplay: display
  }).formatToParts(0).find((part) => part.type === "currency")?.value ?? code;
  if (cacheKey2 !== void 0) {
    if (symbolCache.size >= SYMBOL_CACHE_LIMIT) {
      const oldest = symbolCache.keys().next().value;
      if (oldest !== void 0) symbolCache.delete(oldest);
    }
    symbolCache.set(cacheKey2, symbol);
  }
  return symbol;
}
function getCurrencyName(currency, locale = "en-US") {
  const code = normalizeCurrency(currency);
  const cacheKey2 = typeof locale === "string" ? `${locale}\0${code}` : void 0;
  if (cacheKey2 !== void 0) {
    const cached2 = nameCache.get(cacheKey2);
    if (cached2 !== void 0) {
      nameCache.delete(cacheKey2);
      nameCache.set(cacheKey2, cached2);
      return cached2;
    }
  }
  const name = getDisplayNames(locale, { type: "currency" }).of(code) ?? code;
  if (cacheKey2 !== void 0) {
    if (nameCache.size >= SYMBOL_CACHE_LIMIT) {
      const oldest = nameCache.keys().next().value;
      if (oldest !== void 0) nameCache.delete(oldest);
    }
    nameCache.set(cacheKey2, name);
  }
  return name;
}

// src/utils/date-format.ts
var DAY_MS = 864e5;
var epochDay = (year, month, day) => {
  const date = /* @__PURE__ */ new Date(0);
  date.setUTCFullYear(year, month, day);
  return Math.floor(date.getTime() / DAY_MS);
};
var weekdayOf = (epoch) => ((epoch + 4) % 7 + 7) % 7;
var startOfWeek = (epoch, weekStartsOn) => {
  const weekday = weekdayOf(epoch);
  return epoch - ((weekday < weekStartsOn ? 7 : 0) + weekday - weekStartsOn);
};
var weekYearOf = (year, epoch, weekStartsOn, firstWeekContainsDate) => {
  if (epoch >= startOfWeek(epochDay(year + 1, 0, firstWeekContainsDate), weekStartsOn)) return year + 1;
  if (epoch >= startOfWeek(epochDay(year, 0, firstWeekContainsDate), weekStartsOn)) return year;
  return year - 1;
};
var weekOf = (year, epoch, weekStartsOn, firstWeekContainsDate) => {
  const weekYear = weekYearOf(year, epoch, weekStartsOn, firstWeekContainsDate);
  const firstWeek = startOfWeek(epochDay(weekYear, 0, firstWeekContainsDate), weekStartsOn);
  return Math.round((startOfWeek(epoch, weekStartsOn) - firstWeek) / 7) + 1;
};
var DAYS_IN_MONTH = [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
var isLeapYear = (year) => year % 400 === 0 || year % 4 === 0 && year % 100 !== 0;
var DATE_RE = /^-?(?:(\d{3})|(\d{2})(?:-?(\d{2}))?|W(\d{2})(?:-?(\d{1}))?|)$/;
var TIME_RE = /^(\d{2}(?:[.,]\d*)?)(?::?(\d{2}(?:[.,]\d*)?))?(?::?(\d{2}(?:[.,]\d*)?))?$/;
var ZONE_RE = /^([+-])(\d{2})(?::?(\d{2}))?$/;
var YEAR_RE = /^(?:(\d{4}|[+-]\d{6})|(\d{2}|[+-]\d{4})$)/;
var ZONE_TAIL_RE = /^[^Z+-]*([Z+-].*)$/;
var unit = (value) => value ? parseInt(value, 10) : 1;
var timeUnit = (value) => value && parseFloat(value.replace(",", ".")) || 0;
var parseDay = (text, year) => {
  const match = DATE_RE.exec(text);
  if (!match) return NaN;
  const dayOfYear = unit(match[1]);
  const month = unit(match[2]) - 1;
  const day = unit(match[3]);
  const week = unit(match[4]);
  const weekday = unit(match[5]) - 1;
  if (match[4]) {
    if (week < 1 || week > 53 || weekday < 0 || weekday > 6) return NaN;
    const fourth = epochDay(year, 0, 4);
    return (fourth + (week - 1) * 7 + weekday + 1 - (weekdayOf(fourth) || 7)) * DAY_MS;
  }
  const days = DAYS_IN_MONTH[month] || (isLeapYear(year) ? 29 : 28);
  if (month < 0 || month > 11 || day < 1 || day > days) return NaN;
  if (dayOfYear < 1 || dayOfYear > (isLeapYear(year) ? 366 : 365)) return NaN;
  return epochDay(year, month, Math.max(dayOfYear, day)) * DAY_MS;
};
var parseClock = (text) => {
  const match = TIME_RE.exec(text);
  if (!match) return NaN;
  const hours = timeUnit(match[1]);
  const minutes = timeUnit(match[2]);
  const seconds = timeUnit(match[3]);
  const valid = hours === 24 ? minutes === 0 && seconds === 0 : seconds >= 0 && seconds < 60 && minutes >= 0 && minutes < 60 && hours >= 0 && hours < 25;
  return valid ? hours * 36e5 + minutes * 6e4 + seconds * 1e3 : NaN;
};
var parseZone = (text) => {
  if (text === "Z") return 0;
  const match = ZONE_RE.exec(text);
  if (!match || match[2] === void 0) return 0;
  const minutes = match[3] && parseInt(match[3], 10) || 0;
  if (minutes > 59) return NaN;
  return (match[1] === "+" ? -1 : 1) * (parseInt(match[2], 10) * 36e5 + minutes * 6e4);
};
var parseISO = (value) => {
  const invalid2 = /* @__PURE__ */ new Date(NaN);
  const pieces = value.split(/[T ]/);
  if (pieces.length > 2) return invalid2;
  const firstPiece = pieces[0] ?? "";
  let dateText;
  let timeText;
  if (/:/.test(firstPiece)) {
    timeText = firstPiece;
  } else {
    dateText = firstPiece;
    timeText = pieces[1];
    if (/[Z ]/i.test(dateText)) {
      dateText = value.split(/[Z ]/i)[0] ?? "";
      timeText = value.slice(dateText.length);
    }
  }
  let zoneText;
  if (timeText) {
    const zone = ZONE_TAIL_RE.exec(timeText);
    if (zone && zone[1] !== void 0) {
      zoneText = zone[1];
      timeText = timeText.replace(zoneText, "");
    }
  }
  if (!dateText) return invalid2;
  const yearMatch = YEAR_RE.exec(dateText);
  if (!yearMatch) return invalid2;
  const yearToken = yearMatch[1] || yearMatch[2];
  if (yearToken === void 0) return invalid2;
  const year = yearMatch[1] ? parseInt(yearMatch[1], 10) : parseInt(yearToken, 10) * 100;
  const day = parseDay(dateText.slice(yearToken.length), year);
  if (Number.isNaN(day)) return invalid2;
  const clock = timeText ? parseClock(timeText) : 0;
  if (Number.isNaN(clock)) return invalid2;
  if (zoneText === void 0) {
    const wall = new Date(day + clock);
    const local = /* @__PURE__ */ new Date(0);
    local.setFullYear(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
    local.setHours(wall.getUTCHours(), wall.getUTCMinutes(), wall.getUTCSeconds(), wall.getUTCMilliseconds());
    return local;
  }
  const offset = parseZone(zoneText);
  return Number.isNaN(offset) ? invalid2 : new Date(day + clock + offset);
};
var EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
var EN_PERIODS = {
  am: ["AM", "a.m.", "a", "am"],
  pm: ["PM", "p.m.", "p", "pm"],
  midnight: ["midnight", "midnight", "mi", "midnight"],
  noon: ["noon", "noon", "n", "noon"],
  morning: ["in the morning", "in the morning", "in the morning", "in the morning"],
  afternoon: ["in the afternoon", "in the afternoon", "in the afternoon", "in the afternoon"],
  evening: ["in the evening", "in the evening", "in the evening", "in the evening"],
  night: ["at night", "at night", "at night", "at night"]
};
var EN_LONG_DATE = { full: "EEEE, MMMM do, y", long: "MMMM do, y", medium: "MMM d, y", short: "MM/dd/yyyy" };
var EN_LONG_TIME = { full: "h:mm:ss a zzzz", long: "h:mm:ss a z", medium: "h:mm:ss a", short: "h:mm a" };
var EN_LONG_DATE_TIME = {
  full: "{{date}} 'at' {{time}}",
  long: "{{date}} 'at' {{time}}",
  medium: "{{date}}, {{time}}",
  short: "{{date}}, {{time}}"
};
var sliceName = (name, width) => width === "narrow" ? name.charAt(0) : width === "short" ? name.slice(0, 2) : width === "abbreviated" ? name.slice(0, 3) : name;
var englishOrdinal = (value) => {
  const rest = value % 100;
  if (rest > 20 || rest < 10) {
    if (rest % 10 === 1) return `${value}st`;
    if (rest % 10 === 2) return `${value}nd`;
    if (rest % 10 === 3) return `${value}rd`;
  }
  return `${value}th`;
};
var englishNames = {
  era: (era, width) => width === "wide" ? era === 0 ? "Before Christ" : "Anno Domini" : width === "narrow" ? era === 0 ? "B" : "A" : era === 0 ? "BC" : "AD",
  quarter: (quarter, width) => width === "wide" ? `${englishOrdinal(quarter)} quarter` : width === "narrow" ? String(quarter) : `Q${quarter}`,
  month: (month, width) => {
    const name = EN_MONTHS[month] ?? "";
    return width === "narrow" ? name.charAt(0) : width === "wide" ? name : name.slice(0, 3);
  },
  day: (day, width) => sliceName(EN_DAYS[day] ?? "", width),
  dayPeriod: (period, width) => EN_PERIODS[period][width === "abbreviated" || width === "short" ? 0 : width === "wide" ? 1 : 2],
  ordinalNumber: (value) => englishOrdinal(value),
  long: (kind, width) => (kind === "date" ? EN_LONG_DATE : kind === "time" ? EN_LONG_TIME : EN_LONG_DATE_TIME)[width],
  weekStartsOn: 0,
  firstWeekContainsDate: 1
};
var intlName = (locale, options, date, type) => {
  const part = getDateTimeFormat(locale, { ...options, timeZone: "UTC" }).formatToParts(date).find((p) => p.type === type);
  return part ? part.value : "";
};
var intlNames = (locale) => {
  const intlWidth = (width) => width === "wide" ? "long" : width === "narrow" ? "narrow" : "short";
  let weekInfo;
  try {
    const resolved = typeof locale === "string" ? new Intl.Locale(locale) : locale;
    const info = resolved;
    weekInfo = typeof info.getWeekInfo === "function" ? info.getWeekInfo() : info.weekInfo;
  } catch {
    weekInfo = void 0;
  }
  const result = {
    era: (era, width) => intlName(locale, { era: intlWidth(width) }, new Date(Date.UTC(era ? 2e3 : -2e3, 0, 1)), "era"),
    quarter: englishNames.quarter,
    month: (month, width, context) => intlName(locale, context === "standalone" ? { month: intlWidth(width) } : { month: intlWidth(width), day: "numeric" }, new Date(Date.UTC(2e3, month, 15)), "month"),
    day: (day, width) => {
      const name = intlName(locale, { weekday: width === "short" ? "short" : intlWidth(width) }, new Date(Date.UTC(2e3, 0, 2 + day)), "weekday");
      return width === "short" ? name.slice(0, 2) : name;
    },
    dayPeriod: (period, width) => period === "am" || period === "pm" ? intlName(locale, { hour: "numeric", hour12: true }, new Date(Date.UTC(2e3, 0, 1, period === "am" ? 1 : 13)), "dayPeriod") : englishNames.dayPeriod(period, width, "formatting"),
    ordinalNumber: (value) => String(value)
  };
  if (weekInfo?.firstDay !== void 0) result.weekStartsOn = weekInfo.firstDay % 7;
  if (weekInfo?.minimalDays !== void 0) result.firstWeekContainsDate = weekInfo.minimalDays;
  return result;
};
var adaptDateFns = (locale) => {
  const { localize, formatLong, options } = locale;
  if (!localize) return locale.code ? intlNames(locale.code) : englishNames;
  const result = {
    era: (era, width) => localize.era(era, { width }),
    quarter: (quarter, width, context) => localize.quarter(quarter, { width, context }),
    month: (month, width, context) => localize.month(month, { width, context }),
    day: (day, width, context) => localize.day(day, { width, context }),
    dayPeriod: (period, width, context) => localize.dayPeriod(period, { width, context }),
    ordinalNumber: (value, ordinalUnit) => localize.ordinalNumber(value, { unit: ordinalUnit })
  };
  if (formatLong) result.long = (kind, width) => formatLong[kind]({ width });
  if (localize.preprocessor) result.preprocessor = localize.preprocessor;
  if (options?.weekStartsOn !== void 0) result.weekStartsOn = options.weekStartsOn;
  if (options?.firstWeekContainsDate !== void 0) result.firstWeekContainsDate = options.firstWeekContainsDate;
  return result;
};
var resolveNames = (locale) => {
  if (locale === void 0) return englishNames;
  if (typeof locale === "string") return /^en(?:-US)?$/i.test(locale) ? englishNames : intlNames(locale);
  if (typeof Intl.Locale === "function" && locale instanceof Intl.Locale) return intlNames(locale);
  return adaptDateFns(locale);
};
var localFields = (date) => ({
  year: date.getFullYear(),
  month: date.getMonth(),
  date: date.getDate(),
  hours: date.getHours(),
  minutes: date.getMinutes(),
  seconds: date.getSeconds(),
  ms: date.getMilliseconds(),
  weekday: date.getDay(),
  offset: date.getTimezoneOffset(),
  time: date.getTime()
});
var shiftedFields = (date, offsetSeconds) => {
  const shifted = new Date(date.getTime() + offsetSeconds * 1e3);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    date: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
    ms: shifted.getUTCMilliseconds(),
    weekday: shifted.getUTCDay(),
    offset: -offsetSeconds / 60,
    time: date.getTime()
  };
};
var pad = (value, length) => {
  const text = Math.abs(value).toString().padStart(length, "0");
  return value < 0 ? `-${text}` : text;
};
var zoneShort = (offset, delimiter) => {
  const sign3 = offset > 0 ? "-" : "+";
  const absolute = Math.abs(offset);
  const hours = Math.trunc(absolute / 60);
  const minutes = absolute % 60;
  return minutes === 0 ? sign3 + hours : sign3 + hours + delimiter + pad(minutes, 2);
};
var zoneFull = (offset, delimiter) => {
  const sign3 = offset > 0 ? "-" : "+";
  const absolute = Math.abs(offset);
  return sign3 + pad(Math.trunc(absolute / 60), 2) + delimiter + pad(absolute % 60, 2);
};
var zoneOptionalMinutes = (offset, delimiter) => offset % 60 === 0 ? (offset > 0 ? "-" : "+") + pad(Math.abs(offset) / 60, 2) : zoneFull(offset, delimiter);
var tokenize = (pattern, long) => {
  const pieces = [];
  let at = 0;
  while (at < pattern.length) {
    const start = at++;
    const letter = pattern.charAt(start);
    if (letter === "'") {
      if (pattern[at] === "'") at++;
      else {
        while (at < pattern.length) {
          if (pattern[at++] !== "'") continue;
          if (pattern[at] === "'") at++;
          else break;
        }
      }
    } else if (long && (letter === "P" || letter === "p")) {
      while (pattern[at] === letter) at++;
      if (letter === "P") while (pattern[at] === "p") at++;
    } else if (!long && "yYQqMLwIdDecihHKkms".includes(letter) && pattern[at] === "o") {
      at++;
    } else if (!long && /\w/.test(letter)) {
      while (pattern[at] === letter) at++;
    } else if (/^[\r\n\u2028\u2029]$/.test(letter)) {
      continue;
    }
    pieces.push(pattern.slice(start, at));
  }
  return pieces;
};
var TOKEN_LETTERS = "GyYuRQqMLwIdDEeciabBhHKkmsSXxOztT";
var LETTER_RE = /[a-zA-Z]/;
var unquote = (text) => text.slice(1, text.endsWith("'") ? -1 : void 0).replace(/''/g, "'");
var expandLong = (token, names) => {
  const widths = ["short", "medium", "long", "full"];
  const pick2 = (count) => widths[Math.min(count, 4) - 1] ?? "short";
  const long = names.long ?? englishNames.long;
  if (token[0] === "p") return long("time", pick2(token.length));
  const timeStart = token.indexOf("p");
  if (timeStart === -1) return long("date", pick2(token.length));
  return long("dateTime", pick2(timeStart)).replace("{{date}}", long("date", pick2(timeStart))).replace("{{time}}", long("time", pick2(token.length - timeStart)));
};
var formatTokens = (fields, pattern, locale, options = {}) => {
  if (typeof pattern !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `format must be a string, received ${describeValue(pattern)}`);
  const names = resolveNames(locale);
  const weekStartsOn = options.weekStartsOn ?? names.weekStartsOn ?? 0;
  const firstWeekContainsDate = options.firstWeekContainsDate ?? names.firstWeekContainsDate ?? 1;
  if (!(weekStartsOn >= 0 && weekStartsOn <= 6)) throw codedRangeError("ERR_OUT_OF_RANGE", "weekStartsOn must be between 0 and 6 inclusively");
  if (!(firstWeekContainsDate >= 1 && firstWeekContainsDate <= 7)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "firstWeekContainsDate must be between 1 and 7 inclusively");
  }
  const expanded = tokenize(pattern, true).map((piece) => piece[0] === "P" || piece[0] === "p" ? expandLong(piece, names) : piece).join("");
  const { year: signedYear, month, date, hours, minutes, seconds, ms, weekday, offset } = fields;
  const epoch = epochDay(signedYear, month, date);
  const eraYear = signedYear > 0 ? signedYear : 1 - signedYear;
  const hour12 = hours % 12;
  const localWeekday = (weekday - weekStartsOn + 8) % 7 || 7;
  const ordinal = (value, ordinalUnit) => names.ordinalNumber(value, ordinalUnit);
  const dayPeriodOf = (kind) => {
    if (kind === "ampm") return hours / 12 >= 1 ? "pm" : "am";
    if (kind === "noon") return hours === 12 ? "noon" : hours === 0 ? "midnight" : hours / 12 >= 1 ? "pm" : "am";
    return hours >= 17 ? "evening" : hours >= 12 ? "afternoon" : hours >= 4 ? "morning" : "night";
  };
  const widthOf = (length, short = false) => length <= 3 ? "abbreviated" : length === 5 ? "narrow" : length === 6 && short ? "short" : "wide";
  const render3 = (token) => {
    const letter = token[0];
    const length = token.length;
    const ordinalToken = token[1] === "o" && length === 2;
    switch (letter) {
      case "G":
        return names.era(signedYear > 0 ? 1 : 0, widthOf(length));
      case "y":
        return ordinalToken ? ordinal(eraYear, "year") : pad(token === "yy" ? eraYear % 100 : eraYear, length);
      case "Y": {
        const weekYear = weekYearOf(signedYear, epoch, weekStartsOn, firstWeekContainsDate);
        const eraWeekYear = weekYear > 0 ? weekYear : 1 - weekYear;
        if (token === "YY") return pad(eraWeekYear % 100, 2);
        return ordinalToken ? ordinal(eraWeekYear, "year") : pad(eraWeekYear, length);
      }
      case "R":
        return pad(weekYearOf(signedYear, epoch, 1, 4), length);
      case "u":
        return pad(signedYear, length);
      case "Q":
      case "q": {
        const quarter = Math.ceil((month + 1) / 3);
        if (ordinalToken) return ordinal(quarter, "quarter");
        if (length <= 2) return pad(quarter, length);
        return names.quarter(quarter, widthOf(length), letter === "Q" ? "formatting" : "standalone");
      }
      case "M":
      case "L":
        if (ordinalToken) return ordinal(month + 1, "month");
        if (length <= 2) return pad(month + 1, length);
        return names.month(month, widthOf(length), letter === "M" ? "formatting" : "standalone");
      case "w": {
        const week = weekOf(signedYear, epoch, weekStartsOn, firstWeekContainsDate);
        return ordinalToken ? ordinal(week, "week") : pad(week, length);
      }
      case "I": {
        const week = weekOf(signedYear, epoch, 1, 4);
        return ordinalToken ? ordinal(week, "week") : pad(week, length);
      }
      case "d":
        return ordinalToken ? ordinal(date, "date") : pad(date, length);
      case "D": {
        const dayOfYear = epoch - epochDay(signedYear, 0, 1) + 1;
        return ordinalToken ? ordinal(dayOfYear, "dayOfYear") : pad(dayOfYear, length);
      }
      case "E":
        return names.day(weekday, widthOf(length, true), "formatting");
      case "i": {
        const isoWeekday = weekday === 0 ? 7 : weekday;
        if (ordinalToken) return ordinal(isoWeekday, "day");
        if (length <= 2) return pad(isoWeekday, length);
        return names.day(weekday, widthOf(length, true), "formatting");
      }
      case "e":
      case "c":
        if (ordinalToken) return ordinal(localWeekday, "day");
        if (length <= 2) return pad(localWeekday, length);
        return names.day(weekday, widthOf(length, true), letter === "e" ? "formatting" : "standalone");
      case "a": {
        const period = dayPeriodOf("ampm");
        if (length <= 2) return names.dayPeriod(period, "abbreviated", "formatting");
        if (length === 3) return names.dayPeriod(period, "abbreviated", "formatting").toLowerCase();
        return names.dayPeriod(period, length === 5 ? "narrow" : "wide", "formatting");
      }
      case "b": {
        const period = dayPeriodOf("noon");
        if (length <= 2) return names.dayPeriod(period, "abbreviated", "formatting");
        if (length === 3) return names.dayPeriod(period, "abbreviated", "formatting").toLowerCase();
        return names.dayPeriod(period, length === 5 ? "narrow" : "wide", "formatting");
      }
      case "B":
        return names.dayPeriod(dayPeriodOf("flexible"), widthOf(length), "formatting");
      case "h":
        return ordinalToken ? ordinal(hour12 || 12, "hour") : pad(hour12 || 12, length);
      case "H":
        return ordinalToken ? ordinal(hours, "hour") : pad(hours, length);
      case "K":
        return ordinalToken ? ordinal(hour12, "hour") : pad(hour12, length);
      case "k":
        return ordinalToken ? ordinal(hours === 0 ? 24 : hours, "hour") : pad(hours === 0 ? 24 : hours, length);
      case "m":
        return ordinalToken ? ordinal(minutes, "minute") : pad(minutes, length);
      case "s":
        return ordinalToken ? ordinal(seconds, "second") : pad(seconds, length);
      case "S":
        return pad(Math.trunc(ms * Math.pow(10, length - 3)), length);
      case "X":
        if (offset === 0) return "Z";
        return length === 1 ? zoneOptionalMinutes(offset, "") : length === 2 || length === 4 ? zoneFull(offset, "") : zoneFull(offset, ":");
      case "x":
        return length === 1 ? zoneOptionalMinutes(offset, "") : length === 2 || length === 4 ? zoneFull(offset, "") : zoneFull(offset, ":");
      case "O":
      case "z":
        return "GMT" + (length >= 4 ? zoneFull(offset, ":") : zoneShort(offset, ":"));
      case "t":
        return pad(Math.trunc(fields.time / 1e3), length);
      case "T":
        return pad(fields.time, length);
      default:
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `Format string contains an unescaped latin alphabet character \`${letter}\``);
    }
  };
  let parts = tokenize(expanded, false).map((piece) => {
    const head = piece.charAt(0);
    if (piece === "''") return { isToken: false, value: "'" };
    if (head === "'") return { isToken: false, value: unquote(piece) };
    if (TOKEN_LETTERS.includes(head)) return { isToken: true, value: piece };
    if (LETTER_RE.test(head)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `Format string contains an unescaped latin alphabet character \`${head}\``);
    return { isToken: false, value: piece };
  });
  if (names.preprocessor) {
    const wall = /* @__PURE__ */ new Date(0);
    wall.setFullYear(signedYear, month, date);
    wall.setHours(hours, minutes, seconds, ms);
    parts = names.preprocessor(wall, parts);
  }
  return parts.map(({ isToken, value }) => {
    if (!isToken) return value;
    if (!options.useAdditionalWeekYearTokens && (value === "YY" || value === "YYYY")) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `Use \`${value.toLowerCase()}\` instead of \`${value}\` (in \`${pattern}\`) for formatting years; pass useAdditionalWeekYearTokens to allow it`);
    }
    if (!options.useAdditionalDayOfYearTokens && (value === "D" || value === "DD")) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `Use \`${value.toLowerCase()}\` instead of \`${value}\` (in \`${pattern}\`) for formatting days of the month; pass useAdditionalDayOfYearTokens to allow it`);
    }
    return render3(value);
  }).join("");
};

// src/utils/date.ts
var toValidDate = (date) => {
  let dateObj;
  if (date instanceof Date) dateObj = date;
  else if (typeof date === "number") dateObj = new Date(date);
  else if (typeof date === "string") {
    const iso = parseISO(date);
    dateObj = Number.isNaN(iso.getTime()) ? new Date(date) : iso;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `date must be a Date, string or number, received ${describeValue(date)}`);
  }
  if (Number.isNaN(dateObj.getTime())) throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid date: ${String(date)}`);
  return dateObj;
};

// src/utils/zone.ts
var ZONE_CACHE_LIMIT = 64;
var offsetFormatters = /* @__PURE__ */ new Map();
var lastZoneKey;
var ZERO_OFFSET_ZONES = /* @__PURE__ */ new Set([
  "utc",
  "etc/utc",
  "gmt",
  "etc/gmt",
  "etc/gmt+0",
  "etc/gmt-0",
  "etc/gmt0"
]);
var ETC_GMT_OFFSET_RE = /^etc\/gmt([+-])(1[0-4]|[1-9])$/;
var ISO_OFFSET_ZONE_RE = /^([+-])([01]\d|2[0-3])(?::?([0-5]\d))?$/;
var MAX_DATE_MS = 864e13;
var resolveFixedOffsetSeconds = (timeZone) => {
  const key = timeZone.toLowerCase();
  if (ZERO_OFFSET_ZONES.has(key)) return 0;
  const etcMatch = ETC_GMT_OFFSET_RE.exec(key);
  if (etcMatch) {
    const sign3 = etcMatch[1];
    const hours = Number(etcMatch[2]);
    if (sign3 === "+" && hours > 12) return void 0;
    return sign3 === "-" ? hours * 3600 : -hours * 3600;
  }
  const isoMatch = ISO_OFFSET_ZONE_RE.exec(key);
  if (isoMatch) {
    const sign3 = isoMatch[1] === "-" ? -1 : 1;
    const seconds = sign3 * (Number(isoMatch[2]) * 3600 + Number(isoMatch[3] ?? 0) * 60);
    return seconds === 0 ? 0 : seconds;
  }
  return void 0;
};
var getOffsetFormatter = (timeZone) => {
  if (typeof timeZone !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `timeZone must be a string, received ${describeValue(timeZone)}`);
  const key = timeZone.toLowerCase();
  const cached2 = offsetFormatters.get(key);
  if (cached2 !== void 0) {
    if (lastZoneKey !== key) {
      offsetFormatters.delete(key);
      offsetFormatters.set(key, cached2);
      lastZoneKey = key;
    }
    return cached2;
  }
  try {
    const formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
      timeZone,
      era: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    offsetFormatters.set(key, formatter);
    lastZoneKey = key;
    if (offsetFormatters.size > ZONE_CACHE_LIMIT) {
      offsetFormatters.delete(offsetFormatters.keys().next().value);
    }
    return formatter;
  } catch {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid time zone: ${timeZone}`);
  }
};
var utcMsFromParts = (year, month, day, hour, minute, second, millisecond = 0) => {
  if (year >= 100) return Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const d = /* @__PURE__ */ new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, second, millisecond);
  return d.getTime();
};
var extractZonedParts = (date, timeZone) => {
  const instant = toValidDate(date);
  if (typeof timeZone !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `timeZone must be a string, received ${describeValue(timeZone)}`);
  }
  const fixedOffset = resolveFixedOffsetSeconds(timeZone);
  if (fixedOffset !== void 0) {
    const shiftedMs = instant.getTime() + fixedOffset * 1e3;
    if (shiftedMs >= -MAX_DATE_MS && shiftedMs <= MAX_DATE_MS) {
      const shifted = fixedOffset === 0 ? instant : new Date(shiftedMs);
      return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        second: shifted.getUTCSeconds(),
        millisecond: shifted.getUTCMilliseconds(),
        offsetSeconds: fixedOffset
      };
    }
  }
  const parts = getOffsetFormatter(timeZone).formatToParts(instant);
  let era = "";
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    switch (part.type) {
      case "era":
        era = part.value;
        break;
      case "year":
        year = Number(part.value);
        break;
      case "month":
        month = Number(part.value);
        break;
      case "day":
        day = Number(part.value);
        break;
      case "hour":
        hour = Number(part.value);
        break;
      case "minute":
        minute = Number(part.value);
        break;
      case "second":
        second = Number(part.value);
        break;
    }
  }
  if (era === "BC") year = 1 - year;
  if (hour === 24) hour = 0;
  const millisecond = instant.getUTCMilliseconds();
  const localAsUtc = utcMsFromParts(year, month, day, hour, minute, second, 0);
  const instantAtSecond = Math.floor(instant.getTime() / 1e3) * 1e3;
  const rawOffset = (localAsUtc - instantAtSecond) / 1e3;
  const offsetSeconds = rawOffset === 0 ? 0 : rawOffset;
  return { year, month, day, hour, minute, second, millisecond, offsetSeconds };
};
var getOffsetSeconds = (date, timeZone) => extractZonedParts(date, timeZone).offsetSeconds;
var assertTimeZone = (timeZone) => {
  if (typeof timeZone !== "string" || resolveFixedOffsetSeconds(timeZone) === void 0) getOffsetFormatter(timeZone);
};

// src/modules/formatter/date-core.ts
function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}
function formatDate(date, formatStr, options = {}) {
  assertObject(options, "options");
  const instant = toValidDate(date);
  const fields = options.timeZone === void 0 ? localFields(instant) : shiftedFields(instant, getOffsetSeconds(instant, options.timeZone));
  return formatTokens(fields, formatStr, options.locale, options);
}
var SECOND = 1e3;
var truncatedQuotient = (diff, size) => {
  const whole = Number(BigInt(diff) / BigInt(size));
  return whole === 0 && diff < 0 ? -0 : whole;
};
var RELATIVE_UNITS = [
  ["year", 315576e5],
  ["month", 26298e5],
  ["week", 6048e5],
  ["day", 864e5],
  ["hour", 36e5],
  ["minute", 6e4]
];
function formatRelativeTime(date, options = {}) {
  assertObject(options, "options");
  const { locale = "en-US", now = /* @__PURE__ */ new Date(), numeric = "auto" } = options;
  const diff = toValidDate(date).getTime() - toValidDate(now).getTime();
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric });
  for (const [unit2, size] of RELATIVE_UNITS) {
    if (Math.abs(diff) >= size) {
      return formatter.format(truncatedQuotient(diff, size), unit2);
    }
  }
  return formatter.format(truncatedQuotient(diff, SECOND), "second");
}

// src/modules/formatter/date.ts
function formatDuration(milliseconds, options = {}) {
  assertObject(options, "options");
  const parsed = toDecimal(milliseconds, "milliseconds");
  if (parsed.isNeg() && !parsed.isZero()) throw outOfRange("milliseconds must be non-negative");
  const { maxUnits = Infinity } = options;
  if (maxUnits !== Infinity && (!Number.isInteger(maxUnits) || maxUnits < 1)) {
    throw outOfRange("maxUnits must be a positive integer");
  }
  const total = BigInt(parsed.floor().toFixed());
  if (total < 1000n) return `${total}ms`;
  let seconds = total / 1000n;
  const parts = [];
  for (const [label, size] of [["d", 86400n], ["h", 3600n], ["m", 60n], ["s", 1n]]) {
    const amount = seconds / size;
    seconds -= amount * size;
    if (amount > 0n) parts.push(`${amount}${label}`);
  }
  return parts.slice(0, maxUnits).join(" ");
}
var DURATION_UNITS = {
  ms: 1,
  msec: 1,
  msecs: 1,
  millisecond: 1,
  milliseconds: 1,
  s: 1e3,
  sec: 1e3,
  secs: 1e3,
  second: 1e3,
  seconds: 1e3,
  m: 6e4,
  min: 6e4,
  mins: 6e4,
  minute: 6e4,
  minutes: 6e4,
  h: 36e5,
  hr: 36e5,
  hrs: 36e5,
  hour: 36e5,
  hours: 36e5,
  d: 864e5,
  day: 864e5,
  days: 864e5,
  w: 6048e5,
  wk: 6048e5,
  wks: 6048e5,
  week: 6048e5,
  weeks: 6048e5
};
var DURATION_PART = /(?:\s*(?:,|\band\b))?\s*([0-9]*\.?[0-9]+)\s*([a-z]*)/iy;
function parseDuration(text) {
  if (typeof text !== "string") {
    throw new NumericTypeError("ERR_INVALID_FORMAT", `text must be a string, received ${describeValue(text)}`);
  }
  const invalid2 = () => {
    throw new NumericTypeError("ERR_INVALID_FORMAT", `Cannot read ${describeValue(text)} as a duration such as "1h 2m 3s"`);
  };
  const source = text.trim();
  if (source === "") return invalid2();
  let total = new ExactDecimal(0);
  let position = 0;
  let parts = 0;
  while (position < source.length) {
    DURATION_PART.lastIndex = position;
    const match = DURATION_PART.exec(source);
    if (!match) return invalid2();
    const rawAmount = match[1];
    const rawUnit = match[2] ?? "";
    if (rawAmount === void 0) return invalid2();
    const size = rawUnit === "" ? 1 : DURATION_UNITS[rawUnit.toLowerCase()];
    if (size === void 0 || rawUnit === "" && (parts > 0 || DURATION_PART.lastIndex < source.length)) return invalid2();
    parts++;
    total = total.add(new ExactDecimal(rawAmount).mul(size));
    position = DURATION_PART.lastIndex;
  }
  const rounded2 = total.toDecimalPlaces(0);
  const milliseconds = rounded2.toNumber();
  if (!rounded2.isFinite()) throw overflowError("Duration");
  if (milliseconds > Number.MAX_SAFE_INTEGER) {
    throw new NumericRangeError("ERR_OVERFLOW", "Duration exceeds Number.MAX_SAFE_INTEGER milliseconds");
  }
  return milliseconds;
}

// src/modules/formatter/case.ts
var assertText = (value) => assertString(value, "text");
function splitWords(text) {
  assertText(text);
  return text.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2").replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$1 ").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}
var upperFirst = (word) => {
  const [first2 = "", ...rest] = Array.from(word);
  return first2.toLocaleUpperCase() + rest.join("");
};
function transformAsciiCase(text, separator, capitalizeFirst, capitalizeRest) {
  const len = text.length;
  let out = "";
  let hasWord = false;
  let i = 0;
  while (i < len) {
    const first2 = text.charCodeAt(i);
    if (first2 >= 128) return void 0;
    const firstIsUpper = first2 >= 65 && first2 <= 90;
    const firstIsLower = first2 >= 97 && first2 <= 122;
    const firstIsDigit = first2 >= 48 && first2 <= 57;
    if (!firstIsUpper && !firstIsLower && !firstIsDigit) {
      i++;
      continue;
    }
    const start = i;
    let prevIsUpper = firstIsUpper;
    let prevIsLowerOrDigit = firstIsLower || firstIsDigit;
    let hasUpperAfterFirst = false;
    i++;
    while (i < len) {
      const code = text.charCodeAt(i);
      if (code >= 128) return void 0;
      const isUpper = code >= 65 && code <= 90;
      const isLower = code >= 97 && code <= 122;
      const isDigit = code >= 48 && code <= 57;
      if (!isUpper && !isLower && !isDigit) break;
      if (isUpper) {
        if (prevIsLowerOrDigit) break;
        if (prevIsUpper && i + 1 < len) {
          const next = text.charCodeAt(i + 1);
          if (next >= 128) return void 0;
          if (next >= 97 && next <= 122) break;
        }
        hasUpperAfterFirst = true;
      }
      prevIsUpper = isUpper;
      prevIsLowerOrDigit = isLower || isDigit;
      i++;
    }
    if (hasWord && separator.length > 0) out += separator;
    const wantUpper = hasWord ? capitalizeRest : capitalizeFirst;
    if (wantUpper || firstIsUpper) {
      const head = wantUpper ? firstIsLower ? String.fromCharCode(first2 - 32) : String.fromCharCode(first2) : String.fromCharCode(first2 + 32);
      const rest = hasUpperAfterFirst ? text.slice(start + 1, i).toLowerCase() : text.slice(start + 1, i);
      out += head + rest;
    } else {
      out += text.slice(start, i);
    }
    hasWord = true;
  }
  return out;
}
function applyCase(text, separator, capitalizeFirst, capitalizeRest) {
  assertText(text);
  const ascii = transformAsciiCase(text, separator, capitalizeFirst, capitalizeRest);
  if (ascii !== void 0) return ascii;
  return splitWords(text).map((word, index) => {
    const lower = word.toLowerCase();
    return (index === 0 ? capitalizeFirst : capitalizeRest) ? upperFirst(lower) : lower;
  }).join(separator);
}
function camelCase(text) {
  return applyCase(text, "", false, true);
}
function pascalCase(text) {
  return applyCase(text, "", true, true);
}
function kebabCase(text) {
  return applyCase(text, "-", false, false);
}
function snakeCase(text) {
  return applyCase(text, "_", false, false);
}
function titleCase(text) {
  return applyCase(text, " ", true, true);
}
var HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};
var HTML_UNESCAPES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'"
};
function escapeHtml(text) {
  assertText(text);
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}
function unescapeHtml(text) {
  assertText(text);
  return text.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (entity) => HTML_UNESCAPES[entity] ?? entity);
}
var isAsciiAlnum = (code) => code >= 65 && code <= 90 || code >= 97 && code <= 122 || code >= 48 && code <= 57;
function countAsciiWords(text) {
  const len = text.length;
  let count = 0;
  let inWord = false;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code >= 128 || code === 95) return void 0;
    if (isAsciiAlnum(code)) {
      if (!inWord) {
        count++;
        inWord = true;
      }
    } else {
      if (inWord && (code === 39 || code === 44 || code === 46 || code === 58 || code === 59) && i + 1 < len && isAsciiAlnum(text.charCodeAt(i + 1))) {
        return void 0;
      }
      inWord = false;
    }
  }
  return count;
}
function countWords(text) {
  assertText(text);
  const ascii = countAsciiWords(text);
  if (ascii !== void 0) return ascii;
  let count = 0;
  for (const chunk2 of wordChunks(text)) {
    for (const segment of getWordSegmenter().segment(chunk2)) {
      if (segment.isWordLike) count++;
    }
  }
  return count;
}
var PRINTABLE_ASCII2 = /^[\x20-\x7E]*$/;
function reverseText(text) {
  assertText(text);
  if (text.length <= 1) return text;
  if (PRINTABLE_ASCII2.test(text)) {
    let out = "";
    for (let i = text.length - 1; i >= 0; i--) out += text[i];
    return out;
  }
  return splitGraphemes(text).reverse().join("");
}

// src/modules/formatter/cleaning.ts
function previousIndex(text, end) {
  const last2 = text.charCodeAt(end - 1);
  const previous = text.charCodeAt(end - 2);
  return end - (last2 >= 56320 && last2 <= 57343 && previous >= 55296 && previous <= 56319 ? 2 : 1);
}
function stripCharacters(text, chars, left, right) {
  assertString(chars, "chars");
  if (!chars || !text) return text;
  const characters = new Set(chars);
  let start = 0;
  let end = text.length;
  if (left) {
    for (const char of text) {
      if (!characters.has(char)) break;
      start += char.length;
    }
  }
  if (right) {
    while (end > start) {
      const previous = previousIndex(text, end);
      if (!characters.has(text.slice(previous, end))) break;
      end = previous;
    }
  }
  return text.slice(start, end);
}
function strip(text, chars) {
  assertString(text, "text");
  return chars === void 0 ? text.trim() : stripCharacters(text, chars, true, true);
}
function lstrip(text, chars) {
  assertString(text, "text");
  return chars === void 0 ? text.trimStart() : stripCharacters(text, chars, true, false);
}
function rstrip(text, chars) {
  assertString(text, "text");
  return chars === void 0 ? text.trimEnd() : stripCharacters(text, chars, false, true);
}
function title(text) {
  assertString(text, "text");
  return text.replace(/\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu, (word) => {
    const lower = word.toLowerCase();
    const first2 = String.fromCodePoint(lower.codePointAt(0));
    return first2.toUpperCase() + lower.slice(first2.length);
  });
}
function endpoint(text, last2) {
  assertString(text, "text");
  if (!text) return "";
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segments = getGraphemeSegmenter().segment(text);
    return segments.containing(last2 ? text.length - 1 : 0).segment;
  }
  return last2 ? text.slice(previousIndex(text, text.length)) : String.fromCodePoint(text.codePointAt(0));
}
function firstChar(text) {
  return endpoint(text, false);
}
function lastChar(text) {
  return endpoint(text, true);
}

// src/modules/formatter/index.ts
var formatNumber = (value, locale, options) => {
  if (options !== void 0) assertObject(options, "options");
  const input = typeof value === "number" ? value : toIntlNumber(value, "value");
  return getNumberFormat(locale, options ?? {}).format(input);
};

// src/modules/math/integer.ts
var MAX_FACTORIAL_NUMBER = 170;
var MAX_FACTORIAL_BIG = 65e3;
var MAX_FIBONACCI_NUMBER = 1476;
var MAX_FIBONACCI_BIG = 1e6;
var MAX_GCD_SCALE = 1e3;
var MAX_PRIME_BITS = 2048;
var toInteger = (value, name) => {
  if (typeof value === "bigint") return checkBigInt(value, name);
  const decimal = toDecimal(value, name);
  if (!decimal.isInteger()) {
    throw new NumericTypeError("ERR_NOT_INTEGER", `${name} must be an integer, received ${describeValue(value)}`);
  }
  return decimal.toBigInt();
};
var factorialTable;
var numberFactorial = (n) => {
  if (!factorialTable) {
    factorialTable = [1];
    let acc = 1n;
    for (let i = 1; i <= MAX_FACTORIAL_NUMBER; i++) {
      acc *= BigInt(i);
      factorialTable.push(Number(acc));
    }
  }
  return factorialTable[n];
};
var product = (lo, hi) => {
  if (hi - lo < 16) {
    let acc = BigInt(lo);
    for (let i = lo + 1; i <= hi; i++) acc *= BigInt(i);
    return acc;
  }
  const mid = lo + hi >> 1;
  return product(lo, mid) * product(mid + 1, hi);
};
function factorial(n) {
  if (typeof n === "number") {
    assertInteger(n, "n");
    if (n < 0) throw outOfRange("Factorial of negative number is not defined");
    if (n > MAX_FACTORIAL_NUMBER) {
      throw outOfRange(
        `Factorial of ${n} exceeds the maximum representable number; pass a bigint (factorial(${n}n)) for an exact result`
      );
    }
    return numberFactorial(n);
  }
  const k = toInteger(n, "n");
  if (k < 0n) throw outOfRange("Factorial of negative number is not defined");
  if (k > BigInt(MAX_FACTORIAL_BIG)) {
    throw outOfRange(`Factorial is supported up to ${MAX_FACTORIAL_BIG}, received ${k}`);
  }
  const result = k < 2n ? 1n : product(2, Number(k));
  return typeof n === "bigint" ? result : result.toString();
}
var fibonacciTable;
var numberFibonacci = (n) => {
  if (!fibonacciTable) {
    fibonacciTable = [0, 1];
    let a = 0n;
    let b = 1n;
    for (let i = 2; i <= MAX_FIBONACCI_NUMBER; i++) {
      [a, b] = [b, a + b];
      fibonacciTable.push(Number(b));
    }
  }
  return fibonacciTable[n];
};
var bigFibonacci = (n) => {
  let a = 0n;
  let b = 1n;
  for (let bit = 31 - Math.clz32(n); bit >= 0; bit--) {
    const c = a * (2n * b - a);
    const d = a * a + b * b;
    if (n >> bit & 1) {
      a = d;
      b = c + d;
    } else {
      a = c;
      b = d;
    }
  }
  return a;
};
function fibonacci(n) {
  if (typeof n === "number") {
    assertInteger(n, "n");
    if (n < 0) throw outOfRange("Fibonacci of negative number is not defined");
    if (n > MAX_FIBONACCI_NUMBER) {
      throw outOfRange(
        `Fibonacci of ${n} exceeds the maximum representable number; pass a bigint (fibonacci(${n}n)) for an exact result`
      );
    }
    return numberFibonacci(n);
  }
  const k = toInteger(n, "n");
  if (k < 0n) throw outOfRange("Fibonacci of negative number is not defined");
  if (k > BigInt(MAX_FIBONACCI_BIG)) {
    throw outOfRange(`Fibonacci is supported up to ${MAX_FIBONACCI_BIG}, received ${k}`);
  }
  const result = bigFibonacci(Number(k));
  return typeof n === "bigint" ? result : result.toString();
}
var gcdBig = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
};
var scale = (da, db) => {
  const places = Math.max(da.decimalPlaces(), db.decimalPlaces());
  if (places > MAX_GCD_SCALE) {
    throw outOfRange(`Arguments may have at most ${MAX_GCD_SCALE} decimal places, received ${places}`);
  }
  const factor = new ExactDecimal(`1e${places}`);
  return {
    a: da.abs().mul(factor).toBigInt(),
    b: db.abs().mul(factor).toBigInt(),
    places
  };
};
var fromScaled = (value, places) => Decimal.from(value < 0n, value < 0n ? -value : value, -places);
function gcd(a, b) {
  if (typeof a === "bigint" && typeof b === "bigint") {
    return gcdBig(checkBigInt(a, "a"), checkBigInt(b, "b"));
  }
  if (typeof a === "number" && typeof b === "number" && Number.isSafeInteger(a) && Number.isSafeInteger(b)) {
    let x2 = Math.abs(a);
    let y2 = Math.abs(b);
    while (y2 !== 0) [x2, y2] = [y2, x2 % y2];
    return x2;
  }
  const kind = kindOf(a, b);
  const { a: x, b: y, places } = scale(toDecimal(a, "a"), toDecimal(b, "b"));
  const result = fromScaled(gcdBig(x, y), places);
  return kind === "number" ? decimalToNumber(result) : decimalToString(result);
}
function lcm(a, b) {
  if (typeof a === "bigint" && typeof b === "bigint") {
    checkBigInt(a, "a");
    checkBigInt(b, "b");
    if (a === 0n || b === 0n) return 0n;
    const g = gcdBig(a, b);
    const result2 = guardBigInt(() => a / g * b);
    return checkBigInt(result2 < 0n ? -result2 : result2, "Result");
  }
  const kind = kindOf(a, b);
  const { a: x, b: y, places } = scale(toDecimal(a, "a"), toDecimal(b, "b"));
  const multiple = x === 0n || y === 0n ? 0n : guardBigInt(() => x / gcdBig(x, y) * y);
  const result = fromScaled(multiple, places);
  return kind === "number" ? decimalToNumber(result) : decimalToString(result);
}
var BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n, 53n, 59n, 61n, 67n, 71n];
var DETERMINISTIC_BOUND = 3317044064679887385961981n;
var modPow = (base, exponent, modulus) => {
  let result = 1n;
  base %= modulus;
  while (exponent > 0n) {
    if (exponent & 1n) result = result * base % modulus;
    base = base * base % modulus;
    exponent >>= 1n;
  }
  return result;
};
var millerRabin = (n) => {
  for (const p of BASES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  const bases = n < DETERMINISTIC_BOUND ? BASES.slice(0, 13) : BASES;
  witness: for (const a of bases) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let r = 1; r < s; r++) {
      x = x * x % n;
      if (x === n - 1n) continue witness;
    }
    return false;
  }
  return true;
};
var trialDivision = (n) => {
  if (n <= 3) return n > 1;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let i = 5; i * i <= n; i += 6) {
    if (n % i === 0 || n % (i + 2) === 0) return false;
  }
  return true;
};
function isPrime(n) {
  if (typeof n === "number") {
    if (!Number.isInteger(n) || n <= 1) return false;
    if (n < 1e6) return trialDivision(n);
    return Number.isSafeInteger(n) ? millerRabin(BigInt(n)) : false;
  }
  if (typeof n === "string") {
    if (!toDecimal(n, "n").isInteger()) return false;
  }
  const value = typeof n === "bigint" ? n : toDecimal(n, "n").toBigInt();
  if (value <= 1n) return false;
  if (value >= 1n << BigInt(MAX_PRIME_BITS)) {
    throw outOfRange(`n may have at most ${MAX_PRIME_BITS} bits for a primality test`);
  }
  return value < 1000000n ? trialDivision(Number(value)) : millerRabin(value);
}

// src/utils/random.ts
var draw = (random) => {
  const value = random();
  if (typeof value !== "number" || !(value >= 0 && value < 1)) {
    throw outOfRange(`random() must return a number from 0 up to, but not including, 1; received ${describeValue(value)}`);
  }
  return value;
};
var assertRandom = (random) => {
  if (typeof random !== "function") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `random must be a function, received ${describeValue(random)}`);
  }
};

// src/modules/math/random.ts
var MAX_NUMBER_SPAN = 9007199254740992;
var MAX_REJECTIONS = 64;
var DIRECT_SPAN = 4294967296n;
var bitLength = (value) => value === 0n ? 0 : value.toString(16).length * 4;
var randomBelow = (span, random) => {
  if (span <= DIRECT_SPAN) return BigInt(Math.floor(draw(random) * Number(span)));
  const bits = bitLength(span - 1n) || 1;
  const chunks = Math.ceil(bits / 32);
  const excess = BigInt(chunks * 32 - bits);
  let candidate = 0n;
  for (let attempt = 0; attempt < MAX_REJECTIONS; attempt++) {
    candidate = 0n;
    for (let i = 0; i < chunks; i++) {
      const word = Math.floor(draw(random) * 4294967296);
      candidate = candidate << 32n | BigInt(word >>> 0);
    }
    candidate >>= excess;
    if (candidate < span) return candidate;
  }
  return candidate % span;
};
function randomInt(min, max, random = Math.random) {
  assertRandom(random);
  if (typeof min === "bigint" && typeof max === "bigint") {
    checkBigInt(min, "min");
    checkBigInt(max, "max");
    if (min > max) throw outOfRange("min must be less than or equal to max");
    return guardBigInt(() => min + randomBelow(max - min + 1n, random));
  }
  if (typeof min === "bigint" || typeof max === "bigint") {
    throw new NumericTypeError("ERR_INVALID_NUMBER", "min and max must both be numbers or both be bigints");
  }
  assertInteger(min, "min");
  assertInteger(max, "max");
  if (min > max) throw outOfRange("min must be less than or equal to max");
  const span = max - min + 1;
  if (span > MAX_NUMBER_SPAN) {
    throw outOfRange("The range is wider than 2^53; pass bigint bounds instead");
  }
  return min + Math.floor(draw(random) * span);
}

// src/utils/utf8.ts
var cachedEncoder;
function encodeUtf8(value) {
  if (typeof TextEncoder === "function") {
    cachedEncoder ?? (cachedEncoder = new TextEncoder());
    return cachedEncoder.encode(value);
  }
  const bytes = [];
  for (const character of value) {
    let code = character.codePointAt(0);
    if (code >= 55296 && code <= 57343) code = 65533;
    if (code < 128) {
      bytes.push(code);
    } else if (code < 2048) {
      bytes.push(192 | code >> 6, 128 | code & 63);
    } else if (code < 65536) {
      bytes.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
    } else {
      bytes.push(
        240 | code >> 18,
        128 | code >> 12 & 63,
        128 | code >> 6 & 63,
        128 | code & 63
      );
    }
  }
  return new Uint8Array(bytes);
}
var NON_ASCII = /[^\x00-\x7f]/;
function utf8ByteLength(value) {
  const len = value.length;
  if (len >= 128 && !NON_ASCII.test(value)) return len;
  let bytes = 0;
  for (let i = 0; i < len; i++) {
    const code = value.charCodeAt(i);
    if (code < 128) {
      bytes += 1;
    } else if (code < 2048) {
      bytes += 2;
    } else if (code >= 55296 && code <= 56319 && i + 1 < len) {
      const next = value.charCodeAt(i + 1);
      if (next >= 56320 && next <= 57343) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

// src/modules/helper/json.ts
var UNSAFE_JSON_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
function inspectAndSanitizeJson(root, maxDepth, protoPolicy) {
  if (root === null || typeof root !== "object") {
    return { ok: true, value: root };
  }
  if (maxDepth !== void 0 && maxDepth < 1) {
    return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON nesting depth exceeds maxDepth") };
  }
  const stack = [{ node: root, depth: 1 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop();
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const child = node[i];
        if (child !== null && typeof child === "object") {
          const nextDepth = depth + 1;
          if (maxDepth !== void 0 && nextDepth > maxDepth) {
            return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON nesting depth exceeds maxDepth") };
          }
          stack.push({ node: child, depth: nextDepth });
        }
      }
    } else {
      const record = node;
      for (const key of Object.getOwnPropertyNames(record)) {
        if (UNSAFE_JSON_KEYS.has(key)) {
          if (protoPolicy === "reject") {
            return { ok: false, error: codedTypeError("ERR_UNSAFE_KEY", `Disallowed JSON property: ${key}`) };
          }
          if (protoPolicy === "strip") {
            delete record[key];
            continue;
          }
        }
        const desc = Object.getOwnPropertyDescriptor(record, key);
        const child = desc && "value" in desc ? desc.value : void 0;
        if (child !== null && typeof child === "object") {
          const nextDepth = depth + 1;
          if (maxDepth !== void 0 && nextDepth > maxDepth) {
            return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON nesting depth exceeds maxDepth") };
          }
          stack.push({ node: child, depth: nextDepth });
        }
      }
    }
  }
  return { ok: true, value: root };
}
function safeJsonParse(text, options) {
  if (typeof text !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `text must be a string, received ${describeValue(text)}`);
  let maxBytes;
  let maxDepth;
  let protoPolicy = "preserve";
  if (options !== void 0) {
    if (!options || typeof options !== "object") throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
    if (options.maxBytes !== void 0) {
      if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "maxBytes must be a positive safe integer");
      }
      maxBytes = options.maxBytes;
    }
    if (options.maxDepth !== void 0) {
      if (!Number.isSafeInteger(options.maxDepth) || options.maxDepth < 0) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "maxDepth must be a non-negative safe integer");
      }
      maxDepth = options.maxDepth;
    }
    if (options.protoPolicy !== void 0) {
      if (options.protoPolicy !== "preserve" && options.protoPolicy !== "strip" && options.protoPolicy !== "reject") {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", 'protoPolicy must be "preserve", "strip", or "reject"');
      }
      protoPolicy = options.protoPolicy;
    }
  }
  if (maxBytes !== void 0 && utf8ByteLength(text) > maxBytes) {
    return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON input exceeds maxBytes") };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error2) {
    return { ok: false, error: error2 };
  }
  if (maxDepth !== void 0 || protoPolicy !== "preserve") {
    return inspectAndSanitizeJson(parsed, maxDepth, protoPolicy);
  }
  return { ok: true, value: parsed };
}
function safeJsonStringify(value, options) {
  let space;
  let maxBytes;
  if (options !== void 0) {
    assertObject(options, "options");
    if (options.space !== void 0) {
      if (typeof options.space !== "string" && (typeof options.space !== "number" || !Number.isFinite(options.space))) {
        throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.space must be a string or finite number, received ${describeValue(options.space)}`);
      }
      space = options.space;
    }
    if (options.maxBytes !== void 0) {
      if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0) {
        throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxBytes must be a positive safe integer, received ${describeValue(options.maxBytes)}`);
      }
      maxBytes = options.maxBytes;
    }
  }
  try {
    const serialized = JSON.stringify(value, void 0, space);
    if (maxBytes !== void 0 && serialized !== void 0 && utf8ByteLength(serialized) > maxBytes) {
      return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON output exceeds maxBytes") };
    }
    return { ok: true, value: serialized };
  } catch (error2) {
    return { ok: false, error: error2 };
  }
}

// src/modules/date/calendar-rules.ts
var DAY_MS2 = 864e5;
var MIN_DAY = -719528;
var MAX_DAY = 2932896;
var weekdayOfSerial = (day) => ((day + 4) % 7 + 7) % 7;
function parseCalendarDateSerial(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Expected YYYY-MM-DD, received ${describeValue(value)}`);
  }
  const year = +value.slice(0, 4);
  const month = +value.slice(5, 7);
  const day = +value.slice(8);
  const date = /* @__PURE__ */ new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid Gregorian calendar date: ${describeValue(value)}`);
  }
  return date.getTime() / DAY_MS2;
}
function formatCalendarDateSerial(day) {
  if (day < MIN_DAY || day > MAX_DAY) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return new Date(day * DAY_MS2).toISOString().slice(0, 10);
}
var DEFAULT_CALENDAR = {
  workdaysPerWeek: 5,
  hasHolidays: false,
  count(start, end) {
    const length = end - start;
    let total = Math.floor(length / 7) * 5;
    for (let i = 0; i < length % 7; i++) {
      const wd = weekdayOfSerial(start + i);
      if (wd !== 0 && wd !== 6) total++;
    }
    return total;
  },
  isBusiness(day) {
    const wd = weekdayOfSerial(day);
    return wd !== 0 && wd !== 6;
  }
};
function normalizeBusinessCalendar(options) {
  assertObject(options, "options");
  if (options.weekend === void 0 && (options.holidays === void 0 || Array.isArray(options.holidays) && options.holidays.length === 0)) {
    return DEFAULT_CALENDAR;
  }
  const weekend = options.weekend ?? [0, 6];
  if (!Array.isArray(weekend) || Array.from(weekend).some((n) => !Number.isInteger(n) || n < 0 || n > 6)) {
    throw codedRangeError(
      "ERR_INVALID_ARG_VALUE",
      `options.weekend must be an array of integers from 0 through 6, received ${describeValue(weekend)}`
    );
  }
  const excluded = new Set(weekend);
  if (excluded.size === 7) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Calendar must contain a working weekday");
  }
  if (options.holidays !== void 0 && !Array.isArray(options.holidays)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.holidays must be an array, received ${describeValue(options.holidays)}`);
  }
  const holidays = [...new Set(Array.from(options.holidays ?? [], parseCalendarDateSerial))].filter((day) => !excluded.has(weekdayOfSerial(day))).sort((a, b) => a - b);
  const lowerBound = (day) => {
    let lo = 0;
    let hi = holidays.length;
    while (lo < hi) {
      const mid = lo + hi >>> 1;
      if (holidays[mid] < day) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const count = (start, end) => {
    const length = end - start;
    let total = Math.floor(length / 7) * (7 - excluded.size);
    for (let i = 0; i < length % 7; i++) {
      if (!excluded.has(weekdayOfSerial(start + i))) total++;
    }
    return total - (lowerBound(end) - lowerBound(start));
  };
  return {
    workdaysPerWeek: 7 - excluded.size,
    hasHolidays: holidays.length > 0,
    count,
    isBusiness: (day) => !excluded.has(weekdayOfSerial(day)) && holidays[lowerBound(day)] !== day
  };
}

// src/modules/date/calendar.ts
var isGregorianLeapYear = (year) => year % 4 === 0 && year % 100 !== 0 || year % 400 === 0;
var daysInGregorianMonth = (year, monthIndex) => {
  if (monthIndex === 1) return isGregorianLeapYear(year) ? 29 : 28;
  return monthIndex === 3 || monthIndex === 5 || monthIndex === 8 || monthIndex === 10 ? 30 : 31;
};
function isValidCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = +value.slice(0, 4);
  const month = +value.slice(5, 7);
  const day = +value.slice(8);
  const date = /* @__PURE__ */ new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function compareCalendarDates(a, b) {
  const left = parseCalendarDateSerial(a);
  const right = parseCalendarDateSerial(b);
  return left < right ? -1 : left > right ? 1 : 0;
}
function addCalendarDays(date, amount) {
  const start = parseCalendarDateSerial(date);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const target = start + amount;
  if (!Number.isSafeInteger(target)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return formatCalendarDateSerial(target);
}
function addCalendarMonths(date, amount) {
  parseCalendarDateSerial(date);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const year = +date.slice(0, 4);
  const monthIndex = +date.slice(5, 7) - 1;
  const day = +date.slice(8);
  const totalMonths = year * 12 + monthIndex + amount;
  if (!Number.isSafeInteger(totalMonths) || totalMonths < 0 || totalMonths > 9999 * 12 + 11) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = totalMonths % 12;
  const clampedDay = Math.min(day, daysInGregorianMonth(targetYear, targetMonthIndex));
  return `${String(targetYear).padStart(4, "0")}-${String(targetMonthIndex + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}
function subCalendarDays(date, amount) {
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  return addCalendarDays(date, -amount);
}
function subCalendarMonths(date, amount) {
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  return addCalendarMonths(date, -amount);
}
function addCalendarYears(date, amount) {
  parseCalendarDateSerial(date);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const year = +date.slice(0, 4);
  const monthIndex = +date.slice(5, 7) - 1;
  const day = +date.slice(8);
  const targetYear = year + amount;
  if (!Number.isSafeInteger(targetYear) || targetYear < 0 || targetYear > 9999) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  const clampedDay = Math.min(day, daysInGregorianMonth(targetYear, monthIndex));
  return `${String(targetYear).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}
function subCalendarYears(date, amount) {
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  return addCalendarYears(date, -amount);
}
function differenceInCalendarDateDays(later, earlier) {
  const diff = parseCalendarDateSerial(later) - parseCalendarDateSerial(earlier);
  return diff === 0 ? 0 : diff;
}

// src/modules/date/business.ts
function isBusinessDay(date, options = {}) {
  return normalizeBusinessCalendar(options).isBusiness(parseCalendarDateSerial(date));
}
function addBusinessDays(date, amount, options = {}) {
  const start = parseCalendarDateSerial(date);
  const rules = normalizeBusinessCalendar(options);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  if (amount === 0) return date;
  const positive = amount > 0;
  const target = Math.abs(amount);
  const available = positive ? MAX_DAY - start : start - MIN_DAY;
  if (!rules.hasHolidays) {
    const fullWeeks = Math.floor((target - 1) / rules.workdaysPerWeek);
    if (fullWeeks > Math.floor(available / 7)) {
      throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
    }
    let remaining = target - fullWeeks * rules.workdaysPerWeek;
    let day = start + (positive ? fullWeeks * 7 : -fullWeeks * 7);
    const step = positive ? 1 : -1;
    while (remaining > 0) {
      day += step;
      if (day < MIN_DAY || day > MAX_DAY) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
      }
      if (rules.isBusiness(day)) remaining--;
    }
    return formatCalendarDateSerial(day);
  }
  const count = (distance) => positive ? rules.count(start + 1, start + distance + 1) : rules.count(start - distance, start);
  if (count(available) < target) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  let low = 1;
  let high = available;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (count(mid) >= target) high = mid;
    else low = mid + 1;
  }
  return formatCalendarDateSerial(start + (positive ? low : -low));
}
function differenceInBusinessDays(start, end, options = {}) {
  const a = parseCalendarDateSerial(start);
  const b = parseCalendarDateSerial(end);
  const rules = normalizeBusinessCalendar(options);
  return a <= b ? rules.count(a, b) : -rules.count(b, a);
}
function nextBusinessDay(date, options = {}) {
  return addBusinessDays(date, 1, options);
}
function previousBusinessDay(date, options = {}) {
  return addBusinessDays(date, -1, options);
}
function listBusinessDays(start, end, options = {}) {
  const from = parseCalendarDateSerial(start);
  const to = parseCalendarDateSerial(end);
  const rules = normalizeBusinessCalendar(options);
  if (from > to) return [];
  const result = [];
  for (let day = from; day <= to; day++) {
    if (rules.isBusiness(day)) result.push(formatCalendarDateSerial(day));
  }
  return result;
}

// src/modules/helper/conversion.ts
var isPlainObject = (value) => {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
var DECIMAL_TEXT = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/;
function toString(value) {
  if (value === null) return "null";
  if (value === void 0) return "undefined";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || typeof value === "bigint" || typeof value === "symbol") {
    return String(value);
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  if (Array.isArray(value) || isPlainObject(value)) {
    try {
      return JSON.stringify(value);
    } catch (error2) {
      const detail = error2 instanceof Error ? `: ${error2.message}` : "";
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `value cannot be represented as deterministic JSON${detail}`);
    }
  }
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `value must be a primitive, Date, array or plain object, received ${describeValue(value)}`);
}
function toNumber(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `value must be a finite number, received ${describeValue(value)}`);
    return value;
  }
  if (typeof value === "bigint") {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw codedRangeError("ERR_OUT_OF_RANGE", "value is outside the safe integer range for number conversion");
    }
    return Number(value);
  }
  if (typeof value !== "string" || value.trim() !== value || !DECIMAL_TEXT.test(value)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `value must be a non-empty decimal numeric string, received ${describeValue(value)}`);
  const result = Number(value);
  if (!Number.isFinite(result)) throw codedRangeError("ERR_INVALID_ARG_VALUE", "value must be finite and within the JavaScript number range");
  if (Number.isInteger(result) && !Number.isSafeInteger(result)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "integer text is outside the safe integer range for number conversion");
  }
  return result;
}
function toBoolean(value) {
  if (typeof value === "boolean") return value;
  if (value === 0 || value === "false") return false;
  if (value === 1 || value === "true") return true;
  throw codedTypeError("ERR_INVALID_ARG_TYPE", 'value must be a boolean, 0, 1, "true" or "false"');
}
function toArray(value) {
  if (value === null || value === void 0) return [];
  return Array.isArray(value) ? [...value] : [value];
}
function safeToNumber(value) {
  if (typeof value === "bigint") {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(value) : null;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!DECIMAL_TEXT.test(text)) return null;
    const result = Number(text);
    if (result === 0) {
      const exponent = text.search(/[eE]/);
      if (/[1-9]/.test(exponent < 0 ? text : text.slice(0, exponent))) return null;
    }
    return Number.isFinite(result) && (!Number.isInteger(result) || Number.isSafeInteger(result)) ? result : null;
  }
  return typeof value === "number" && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)) ? value : null;
}
var INTEGER_TEXT = /^[+-]?\d+$/;
function safeToInteger(value) {
  if (typeof value === "string") {
    const text = value.trim();
    if (!INTEGER_TEXT.test(text)) return null;
    const result2 = Number(text);
    return Number.isSafeInteger(result2) ? result2 : null;
  }
  const result = safeToNumber(value);
  return result !== null && Number.isSafeInteger(result) ? result : null;
}
function safeToBigInt(value) {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return Number.isSafeInteger(value) ? BigInt(value) : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  return INTEGER_TEXT.test(text) ? BigInt(text) : null;
}
function safeToBoolean(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") value = value.trim().toLowerCase();
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return null;
}
function safeToString(value) {
  if (value === null || value === void 0 || typeof value === "number" && !Number.isFinite(value)) return null;
  try {
    if (value instanceof Date && !Number.isFinite(value.getTime())) return null;
    const result = toString(value);
    return typeof result === "string" ? result : null;
  } catch {
    return null;
  }
}
function safeToDecimalString(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const decimal = toDecimal(trimmed, "value");
      return decimal.isZero() ? "0" : decimal.toString();
    } catch {
      return null;
    }
  }
  if (typeof value === "number" || typeof value === "bigint") {
    try {
      const decimal = toDecimal(value, "value");
      return decimal.isZero() ? "0" : decimal.toString();
    } catch {
      return null;
    }
  }
  return null;
}
function safeToCalendarDate(value) {
  return isValidCalendarDate(value) ? value : null;
}

// src/modules/helper/query.ts
var UNSAFE_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var isPlainObject2 = (value) => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
function buildQueryString(values) {
  if (typeof values !== "object" || values === null || Array.isArray(values) || !isPlainObject2(values)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `values must be a plain object, received ${describeValue(values)}`);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (UNSAFE_KEYS.has(key)) throw codedTypeError("ERR_UNSAFE_KEY", `values must not contain the unsafe key "${key}"`);
    if (value === null || value === void 0) continue;
    if (Array.isArray(value)) value.forEach((item) => params.append(key, String(item)));
    else params.append(key, String(value));
  }
  return params.toString();
}
function parseQueryString(query) {
  if (typeof query !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `query must be a string, received ${describeValue(query)}`);
  const result = /* @__PURE__ */ Object.create(null);
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  for (const [key, value] of params) {
    if (UNSAFE_KEYS.has(key)) throw codedTypeError("ERR_UNSAFE_KEY", `query must not contain the unsafe key "${key}"`);
    const previous = result[key];
    if (previous === void 0) result[key] = value;
    else if (Array.isArray(previous)) previous.push(value);
    else result[key] = [previous, value];
  }
  return result;
}

// src/modules/helper/result.ts
function trySync(fn) {
  assertFunction(fn, "fn");
  try {
    return { ok: true, value: fn() };
  } catch (error2) {
    return { ok: false, error: error2 };
  }
}
async function tryAsync(fnOrPromise) {
  const isFn = typeof fnOrPromise === "function";
  const isPromiseLike3 = !isFn && typeof fnOrPromise === "object" && fnOrPromise !== null && typeof fnOrPromise.then === "function";
  if (!isFn && !isPromiseLike3) {
    throw codedTypeError(
      "ERR_INVALID_ARG_TYPE",
      `fnOrPromise must be a function or PromiseLike, received ${describeValue(fnOrPromise)}`
    );
  }
  try {
    const value = isFn ? await fnOrPromise() : await fnOrPromise;
    return { ok: true, value };
  } catch (error2) {
    return { ok: false, error: error2 };
  }
}
var UNSAFE_KEYS2 = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var setOwn = (target, key, value) => {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  });
};
var isErrorLike = (value) => {
  if (value instanceof Error) return true;
  if (typeof value !== "object" || value === null) return false;
  try {
    const record = value;
    return typeof record.name === "string" && typeof record.message === "string";
  } catch {
    return false;
  }
};
function serializeError(error2, options = {}) {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { includeStack = false, maxDepth = 5, includeCustomProperties = true } = options;
  assertBoolean(includeStack, "options.includeStack");
  assertBoolean(includeCustomProperties, "options.includeCustomProperties");
  assertInteger(maxDepth, "options.maxDepth");
  if (maxDepth < 0 || maxDepth > 20) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 0 through 20, received ${describeValue(maxDepth)}`);
  }
  const seen = /* @__PURE__ */ new WeakSet();
  const toJsonSafe = (value, depth) => {
    if (value === null || value === void 0) return value;
    if (typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
    if (typeof value === "bigint") return `${value}n`;
    if (typeof value === "symbol" || typeof value === "function") return String(value);
    if (typeof value !== "object") return String(value);
    if (seen.has(value)) return "[Circular]";
    if (depth >= maxDepth) return "[MaxDepth]";
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
    }
    if (value instanceof RegExp) return String(value);
    if (isErrorLike(value)) {
      return serializeNode(value, depth + 1);
    }
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        return value.map((item) => toJsonSafe(item, depth + 1));
      }
      const out = {};
      for (const key of Object.keys(value)) {
        if (UNSAFE_KEYS2.has(key)) continue;
        try {
          setOwn(out, key, toJsonSafe(value[key], depth + 1));
        } catch {
          setOwn(out, key, "[Unreadable]");
        }
      }
      return out;
    } finally {
      seen.delete(value);
    }
  };
  const serializeNode = (value, depth) => {
    if (!isErrorLike(value)) {
      let message;
      try {
        if (typeof value === "string") message = value;
        else if (typeof value === "bigint") message = `${value}n`;
        else if (typeof value === "object" && value !== null) {
          const safe2 = toJsonSafe(value, depth);
          message = JSON.stringify(safe2);
        } else {
          message = String(value);
        }
      } catch {
        message = `Non-error value of type ${typeof value}`;
      }
      return { name: "NonError", message };
    }
    seen.add(value);
    try {
      const out = {
        name: String(value.name || "Error"),
        message: String(value.message ?? "")
      };
      if (hasErrorCode(value)) {
        out.code = value.code;
      }
      const argument = getErrorArgument(value);
      if (argument !== void 0) {
        out.argument = argument;
      }
      if (includeStack && typeof value.stack === "string") {
        out.stack = value.stack;
      }
      if (depth < maxDepth) {
        try {
          const cause = value.cause;
          if (cause !== void 0) {
            out.cause = isErrorLike(cause) ? seen.has(cause) ? "[Circular]" : serializeNode(cause, depth + 1) : toJsonSafe(cause, depth + 1);
          }
        } catch {
          out.cause = "[Unreadable]";
        }
        try {
          const errors = value.errors;
          if (Array.isArray(errors)) {
            out.errors = errors.map(
              (item) => isErrorLike(item) ? seen.has(item) ? "[Circular]" : serializeNode(item, depth + 1) : toJsonSafe(item, depth + 1)
            );
          }
        } catch {
          out.errors = ["[Unreadable]"];
        }
        if (includeCustomProperties) {
          for (const key of Object.keys(value)) {
            if (UNSAFE_KEYS2.has(key) || key === "name" || key === "message" || key === "stack" || key === "cause" || key === "code" || key === "argument" || key === "errors") {
              continue;
            }
            try {
              setOwn(out, key, toJsonSafe(value[key], depth + 1));
            } catch {
              setOwn(out, key, "[Unreadable]");
            }
          }
        }
      }
      return out;
    } finally {
      seen.delete(value);
    }
  };
  return serializeNode(error2, 0);
}

// src/modules/algorithms/helpers.ts
var getInBounds = (arr, index) => arr[index];
var swapInBounds = (arr, a, b) => {
  const temp = getInBounds(arr, a);
  arr[a] = getInBounds(arr, b);
  arr[b] = temp;
};
var merge = (left, right, compareFn) => {
  const result = [];
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    const leftVal = getInBounds(left, leftIndex);
    const rightVal = getInBounds(right, rightIndex);
    if (compareFn(leftVal, rightVal) <= 0) {
      result.push(leftVal);
      leftIndex++;
    } else {
      result.push(rightVal);
      rightIndex++;
    }
  }
  return [...result, ...left.slice(leftIndex), ...right.slice(rightIndex)];
};
var heapify = (arr, n, i, compareFn) => {
  let largest = i;
  const left = 2 * i + 1;
  const right = 2 * i + 2;
  if (left < n && compareFn(getInBounds(arr, left), getInBounds(arr, largest)) > 0) {
    largest = left;
  }
  if (right < n && compareFn(getInBounds(arr, right), getInBounds(arr, largest)) > 0) {
    largest = right;
  }
  if (largest !== i) {
    swapInBounds(arr, i, largest);
    heapify(arr, n, largest, compareFn);
  }
};

// src/modules/algorithms/search.ts
var binarySearch = (arr, target, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  let left = 0;
  let right = arr.length - 1;
  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    const comparison = compareFn(getInBounds(arr, mid), target);
    if (comparison === 0) {
      return mid;
    } else if (comparison < 0) {
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }
  return -1;
};
var linearSearch = (arr, target, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  for (let i = 0; i < arr.length; i++) {
    if (compareFn(getInBounds(arr, i), target) === 0) {
      return i;
    }
  }
  return -1;
};

// src/modules/algorithms/sort.ts
var MAX_COUNTING_SORT_RANGE = 1e7;
var assertSafeIntegers = (arr) => {
  assertArray(arr, "arr");
  for (let i = 0; i < arr.length; i++) {
    const num = arr[i];
    if (typeof num !== "number" || !Number.isFinite(num)) throw invalidNumber(`arr[${i}]`, num);
    if (!Number.isSafeInteger(num)) {
      throw outOfRange(`Only safe integers are supported, received ${describeValue(num)} at index ${i}`);
    }
  }
};
var QUICKSORT_INSERTION_CUTOFF = 16;
var quickSort = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  const n = arr.length;
  if (n <= 1) return [...arr];
  const result = [...arr];
  const stack = [0, n - 1];
  while (stack.length > 0) {
    let hi = stack.pop();
    let lo = stack.pop();
    while (hi - lo > QUICKSORT_INSERTION_CUTOFF) {
      const mid = lo + hi >>> 1;
      const a = result[lo];
      const b = result[mid];
      const c = result[hi];
      const pivot = compareFn(a, b) < 0 ? compareFn(b, c) < 0 ? b : compareFn(a, c) < 0 ? c : a : compareFn(a, c) < 0 ? a : compareFn(b, c) < 0 ? c : b;
      let lt = lo;
      let i = lo;
      let gt = hi;
      while (i <= gt) {
        const item = result[i];
        const cmp = compareFn(item, pivot);
        if (cmp < 0) {
          result[i] = result[lt];
          result[lt] = item;
          lt++;
          i++;
        } else if (cmp > 0) {
          result[i] = result[gt];
          result[gt] = item;
          gt--;
        } else {
          i++;
        }
      }
      const leftSize = lt - lo;
      const rightSize = hi - gt;
      if (leftSize > rightSize) {
        if (leftSize > 1) stack.push(lo, lt - 1);
        lo = gt + 1;
      } else {
        if (rightSize > 1) stack.push(gt + 1, hi);
        hi = lt - 1;
      }
    }
    for (let i = lo + 1; i <= hi; i++) {
      const current = result[i];
      let j = i - 1;
      while (j >= lo && compareFn(result[j], current) > 0) {
        result[j + 1] = result[j];
        j--;
      }
      result[j + 1] = current;
    }
  }
  return result;
};
var mergeSort = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  if (arr.length <= 1) return [...arr];
  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid), compareFn);
  const right = mergeSort(arr.slice(mid), compareFn);
  return merge(left, right, compareFn);
};
var insertionSort = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  const result = [...arr];
  for (let i = 1; i < result.length; i++) {
    const current = getInBounds(result, i);
    let j = i - 1;
    while (j >= 0 && compareFn(getInBounds(result, j), current) > 0) {
      result[j + 1] = getInBounds(result, j);
      j--;
    }
    result[j + 1] = current;
  }
  return result;
};
var selectionSort = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  const result = [...arr];
  for (let i = 0; i < result.length - 1; i++) {
    let minIndex = i;
    for (let j = i + 1; j < result.length; j++) {
      if (compareFn(getInBounds(result, j), getInBounds(result, minIndex)) < 0) {
        minIndex = j;
      }
    }
    if (minIndex !== i) {
      swapInBounds(result, i, minIndex);
    }
  }
  return result;
};
var bubbleSort = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  const result = [...arr];
  let swapped;
  for (let i = 0; i < result.length - 1; i++) {
    swapped = false;
    for (let j = 0; j < result.length - i - 1; j++) {
      if (compareFn(getInBounds(result, j), getInBounds(result, j + 1)) > 0) {
        swapInBounds(result, j, j + 1);
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return result;
};
var heapSort = (arr, compareFn = defaultCompare) => {
  assertArray(arr, "arr");
  const result = [...arr];
  const n = result.length;
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
    heapify(result, n, i, compareFn);
  }
  for (let i = n - 1; i > 0; i--) {
    swapInBounds(result, 0, i);
    heapify(result, i, 0, compareFn);
  }
  return result;
};
var u32At = (arr, index) => arr[index];
var f64At = (arr, index) => arr[index];
var countingSort = (arr) => {
  assertSafeIntegers(arr);
  if (arr.length <= 1) return [...arr];
  let min = arr[0];
  let max = min;
  for (const num of arr) {
    if (num < min) min = num;
    if (num > max) max = num;
  }
  const range2 = max - min;
  if (range2 > MAX_COUNTING_SORT_RANGE) {
    throw outOfRange(
      `Value range ${range2} exceeds counting sort limit of ${MAX_COUNTING_SORT_RANGE}; use radixSort or mergeSort`
    );
  }
  const count = new Uint32Array(range2 + 1);
  for (const num of arr) {
    const bucket = num - min;
    count[bucket] = u32At(count, bucket) + 1;
  }
  for (let i = 1; i <= range2; i++) {
    count[i] = u32At(count, i) + u32At(count, i - 1);
  }
  const result = new Array(arr.length);
  for (let i = arr.length - 1; i >= 0; i--) {
    const value = arr[i];
    const bucket = value - min;
    const slot = u32At(count, bucket) - 1;
    count[bucket] = slot;
    result[slot] = value;
  }
  return result;
};
var radixSortMagnitudes = (values) => {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  let source = values;
  let target = new Float64Array(values.length);
  const count = new Uint32Array(256);
  for (let divisor = 1; divisor <= max; divisor *= 256) {
    count.fill(0);
    for (let i = 0; i < source.length; i++) {
      const byte = Math.floor(f64At(source, i) / divisor) % 256;
      count[byte] = u32At(count, byte) + 1;
    }
    for (let i = 1; i < 256; i++) {
      count[i] = u32At(count, i) + u32At(count, i - 1);
    }
    for (let i = source.length - 1; i >= 0; i--) {
      const value = f64At(source, i);
      const byte = Math.floor(value / divisor) % 256;
      const slot = u32At(count, byte) - 1;
      count[byte] = slot;
      target[slot] = value;
    }
    [source, target] = [target, source];
  }
  return source;
};
var radixSortBigMagnitudes = (values) => {
  let max = 0n;
  for (const v of values) if (v > max) max = v;
  let source = values;
  let target = new Array(values.length);
  const count = new Uint32Array(65536);
  for (let shift = 0n; max >> shift > 0n; shift += 16n) {
    count.fill(0);
    for (const v of source) {
      const chunk2 = Number(v >> shift & 0xffffn);
      count[chunk2] = u32At(count, chunk2) + 1;
    }
    for (let i = 1; i < 65536; i++) {
      count[i] = u32At(count, i) + u32At(count, i - 1);
    }
    for (let i = source.length - 1; i >= 0; i--) {
      const value = source[i];
      const chunk2 = Number(value >> shift & 0xffffn);
      const slot = u32At(count, chunk2) - 1;
      count[chunk2] = slot;
      target[slot] = value;
    }
    [source, target] = [target, source];
  }
  return source;
};
function radixSort(arr) {
  assertArray(arr, "arr");
  if (arr.length > 0 && typeof arr[0] === "bigint") {
    for (let i = 0; i < arr.length; i++) {
      if (typeof arr[i] !== "bigint") throw invalidNumber(`arr[${i}]`, arr[i]);
    }
    const items = arr;
    const negatives2 = radixSortBigMagnitudes(items.filter((v) => v < 0n).map((v) => -v)).reverse().map((v) => -v);
    return negatives2.concat(radixSortBigMagnitudes(items.filter((v) => v >= 0n)));
  }
  assertSafeIntegers(arr);
  if (arr.length <= 1) return [...arr];
  const numbers = arr;
  const negatives = [];
  const positives = [];
  for (const v of numbers) (v < 0 ? negatives : positives).push(v < 0 ? -v : v);
  const sortedNegatives = Array.from(radixSortMagnitudes(Float64Array.from(negatives)), (v) => -v).reverse();
  return sortedNegatives.concat(Array.from(radixSortMagnitudes(Float64Array.from(positives))));
}

// src/modules/object/internal.ts
var UNSAFE_KEYS3 = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
var setOwn2 = (obj, key, value) => {
  Object.defineProperty(obj, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true
  });
};
var isPlainObject3 = (value) => {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};
var guardDepth = (name, run) => {
  try {
    return run();
  } catch (error2) {
    if (/call stack size exceeded|too much recursion/i.test(String(error2?.message))) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must not be nested deeper than the runtime call stack allows`);
    }
    throw error2;
  }
};

// src/modules/object/path.ts
var parsePath = (path) => {
  if (Array.isArray(path)) return path.map(String);
  if (typeof path !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `path must be a string or an array, received ${describeValue(path)}`);
  return path.split(/[.[\]]+/).filter(Boolean);
};
var MAX_ARRAY_GAP = 1e4;
var assertArrayGrowth = (length, key, value, isLeaf) => {
  const next = key === "length" && isLeaf ? Number(value) : /^(?:0|[1-9]\d*)$/.test(key) ? Number(key) : 0;
  if (next > length + MAX_ARRAY_GAP) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `path must not extend an array by more than ${MAX_ARRAY_GAP} empty slots`);
  }
};
var getByPath = (obj, path, defaultValue) => {
  let current = obj;
  for (const key of parsePath(path)) {
    if (current === null || current === void 0) return defaultValue;
    const target = Object(current);
    if (!hasOwn(target, key)) return defaultValue;
    current = target[key];
  }
  return current === void 0 ? defaultValue : current;
};
var hasByPath = (obj, path) => {
  const keys = parsePath(path);
  if (keys.length === 0) return false;
  let current = obj;
  for (let depth = 0; depth < keys.length; depth++) {
    if (typeof current !== "object" && typeof current !== "function" || current === null) return false;
    const key = keys[depth];
    if (key === void 0) return false;
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor === void 0) return false;
    if (depth === keys.length - 1) return true;
    if (!("value" in descriptor)) return false;
    current = descriptor.value;
  }
  return true;
};
var setByPath = (obj, path, value) => {
  if (typeof obj !== "object" || obj === null) throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be an object or an array, received ${describeValue(obj)}`);
  const keys = parsePath(path);
  if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "path must contain at least one key");
  const unsafe2 = keys.find((key) => UNSAFE_KEYS3.has(key));
  if (unsafe2 !== void 0) throw codedTypeError("ERR_UNSAFE_KEY", `path must not contain the unsafe key "${unsafe2}"`);
  const write = (node, depth) => {
    const key = keys[depth];
    const isLeaf = depth === keys.length - 1;
    let copy;
    if (Array.isArray(node)) {
      assertArrayGrowth(node.length, key, value, isLeaf);
      copy = [...node];
    } else if (isPlainObject3(node)) {
      copy = { ...node };
    } else if (node === null || typeof node !== "object") {
      const isIndex = /^(?:0|[1-9]\d*)$/.test(key);
      if (isIndex) assertArrayGrowth(0, key, value, isLeaf);
      copy = isIndex ? [] : {};
    } else {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `path crosses a non-plain object at "${keys.slice(0, depth).join(".") || "(root)"}"`);
    }
    copy[key] = isLeaf ? value : write(hasOwn(copy, key) ? copy[key] : void 0, depth + 1);
    return copy;
  };
  return write(obj, 0);
};
var deleteByPath = (obj, path) => {
  if (typeof obj !== "object" || obj === null) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be an object or an array, received ${describeValue(obj)}`);
  }
  const keys = parsePath(path);
  if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "path must contain at least one key");
  const unsafe2 = keys.find((key) => UNSAFE_KEYS3.has(key));
  if (unsafe2 !== void 0) throw codedTypeError("ERR_UNSAFE_KEY", `path must not contain the unsafe key "${unsafe2}"`);
  const remove = (node, depth) => {
    const key = keys[depth];
    let copy;
    if (Array.isArray(node)) copy = [...node];
    else if (isPlainObject3(node)) copy = { ...node };
    else throw codedTypeError("ERR_INVALID_ARG_TYPE", `path crosses a non-plain object at "${keys.slice(0, depth).join(".") || "(root)"}"`);
    if (!hasOwn(copy, key)) return copy;
    if (depth === keys.length - 1) {
      if (Array.isArray(copy) && /^(?:0|[1-9]\d*)$/.test(key)) {
        const index = Number(key);
        if (index < copy.length) copy.splice(index, 1);
      } else {
        delete copy[key];
      }
      return copy;
    }
    const next = copy[key];
    if (next === null || typeof next !== "object") return copy;
    copy[key] = remove(next, depth + 1);
    return copy;
  };
  return remove(obj, 0);
};

// src/modules/object/pick-omit.ts
var pick = (obj, keys) => {
  assertObject(obj, "obj");
  assertArray(keys, "keys");
  const result = {};
  for (const key of keys) {
    if (hasOwn(obj, key)) setOwn2(result, key, obj[key]);
  }
  return result;
};
function pickBy(obj, predicate) {
  assertObject(obj, "obj");
  assertFunction(predicate, "predicate");
  const result = {};
  for (const key of Reflect.ownKeys(obj)) {
    if (!Object.prototype.propertyIsEnumerable.call(obj, key)) continue;
    const value = obj[key];
    if (predicate(value, key, obj)) setOwn2(result, key, value);
  }
  return result;
}
function omitBy(obj, predicate) {
  assertObject(obj, "obj");
  assertFunction(predicate, "predicate");
  return pickBy(obj, (value, key, source) => !predicate(value, key, source));
}
var omit = (obj, keys) => {
  assertObject(obj, "obj");
  assertArray(keys, "keys");
  const excluded = /* @__PURE__ */ new Set();
  for (const key of keys) excluded.add(typeof key === "symbol" ? key : String(key));
  const result = {};
  for (const key of Reflect.ownKeys(obj)) {
    if (!excluded.has(key) && Object.prototype.propertyIsEnumerable.call(obj, key)) {
      setOwn2(result, key, obj[key]);
    }
  }
  return result;
};
var mapValues = (obj, fn) => {
  assertObject(obj, "obj");
  assertFunction(fn, "fn");
  const result = {};
  for (const key of Object.keys(obj)) {
    setOwn2(result, key, fn(obj[key], key));
  }
  return result;
};

// src/modules/object/clone-merge.ts
var deepClone = (obj) => {
  return guardDepth("obj", () => structuredClone(obj));
};
var mergeObjects = (target, source) => {
  assertObject(target, "target");
  assertObject(source, "source");
  return { ...target, ...source };
};
var mergePlainObjects = (target, source, seen) => {
  const result = {};
  const assign = (from) => {
    if (seen.has(from)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "deepMerge inputs must not contain circular references");
    }
    seen.add(from);
    try {
      for (const key of Object.keys(from)) {
        if (UNSAFE_KEYS3.has(key)) continue;
        const value = from[key];
        const existing = result[key];
        result[key] = isPlainObject3(value) ? mergePlainObjects(isPlainObject3(existing) ? existing : {}, value, seen) : value;
      }
    } finally {
      seen.delete(from);
    }
  };
  assign(target);
  assign(source);
  return result;
};
var deepMerge = (target, source) => {
  assertObject(target, "target");
  assertObject(source, "source");
  return guardDepth("deepMerge inputs", () => mergePlainObjects(
    target,
    source,
    /* @__PURE__ */ new WeakSet()
  ));
};

// src/modules/object/flatten-diff.ts
var MAX_MATCH_STEPS = 5e6;
var isObject = (value) => typeof value === "object" && value !== null;
var isEnum = (obj, key) => Object.prototype.propertyIsEnumerable.call(obj, key);
var enumSyms = (obj) => Object.getOwnPropertySymbols(obj).filter((key) => isEnum(obj, key));
var bytesOf = (value) => {
  const isView = ArrayBuffer.isView(value);
  const bytes = isView ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(value);
  return isView || bytes.buffer === value ? bytes : void 0;
};
var SIGNATURE_FIELDS = 16;
var signatureOf = (value, depth = 0) => {
  if (!isObject(value)) return typeof value === "function" ? "function" : `${typeof value}:${String(value)}`;
  if (value instanceof Date) return `date:${value.getTime()}`;
  if (depth > 1) return "object";
  const fields = Array.isArray(value) ? value.slice(0, SIGNATURE_FIELDS).map((item) => signatureOf(item, depth + 1)) : ArrayBuffer.isView(value) ? [] : Object.keys(value).sort().slice(0, SIGNATURE_FIELDS).map((key) => `${key}=${signatureOf(value[key], depth + 1)}`);
  return `{${fields.join()}}`;
};
var equalPairs = (a, b, state, assumed, onEqual) => {
  const visited = [];
  let provisional = false;
  let reliedOnLocal = false;
  const firstPartner = /* @__PURE__ */ new WeakMap();
  const morePartners = /* @__PURE__ */ new Map();
  const pending = [];
  const isOuterAssumed = (x, y) => {
    if (assumed?.(x, y) !== true) return false;
    provisional = true;
    return true;
  };
  const isAssumed = (x, y) => {
    if (firstPartner.get(x) === y || morePartners.get(x)?.has(y) === true) {
      reliedOnLocal = true;
      return true;
    }
    return isOuterAssumed(x, y);
  };
  const remember = (x, y) => {
    if (!firstPartner.has(x)) {
      firstPartner.set(x, y);
      return;
    }
    const partners = morePartners.get(x);
    if (partners) partners.add(y);
    else morePartners.set(x, /* @__PURE__ */ new Set([y]));
  };
  const markDifferent = (x, y) => {
    if (!isObject(x) || !isObject(y)) return;
    const different = state.different ?? (state.different = /* @__PURE__ */ new WeakMap());
    const partners = different.get(x);
    if (partners) partners.add(y);
    else different.set(x, new WeakSet([y]));
  };
  const compare = (x, y) => {
    if (x === y || x !== x && y !== y) return true;
    if (!isObject(x) || !isObject(y)) return false;
    pending.push([x, y]);
    return true;
  };
  const compareIndexed = (x, y) => {
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!compare(x[i], y[i])) return false;
    return true;
  };
  const adopt = (pairs) => {
    for (const [x, y] of pairs) {
      if (firstPartner.get(x) === y || morePartners.get(x)?.has(y)) continue;
      remember(x, y);
      if (assumed) visited.push([x, y]);
    }
  };
  const matchRest = (left, right) => {
    if (left.length !== right.length) return false;
    if (left.length === 1) return compare(left[0], right[0]);
    const buckets = /* @__PURE__ */ new Map();
    for (const item of right) {
      const signature = signatureOf(item);
      const bucket = buckets.get(signature);
      if (bucket) bucket.push(item);
      else buckets.set(signature, [item]);
    }
    return left.every((item) => {
      const bucket = buckets.get(signatureOf(item)) ?? [];
      const index = bucket.findIndex((candidate) => equalPairs(item, candidate, state, isAssumed, adopt));
      if (index < 0) return false;
      bucket.splice(index, 1);
      return true;
    });
  };
  const compareObjects = (x, y) => {
    const prototype = Object.getPrototypeOf(x);
    if (prototype !== Object.getPrototypeOf(y)) return false;
    if (state.different?.get(x)?.has(y)) return false;
    if (assumed !== void 0 && isOuterAssumed(x, y)) return true;
    if (assumed && ++state.steps > MAX_MATCH_STEPS) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `deepEqual inputs must not need more than ${MAX_MATCH_STEPS} Set/Map matching steps`);
    }
    const first2 = firstPartner.get(x);
    if (first2 === y) return true;
    if (first2 === void 0) {
      firstPartner.set(x, y);
    } else {
      const partners = morePartners.get(x);
      if (partners?.has(y)) return true;
      remember(x, y);
    }
    if (assumed) visited.push([x, y]);
    if (Array.isArray(x) || Array.isArray(y)) {
      if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return false;
      for (let i = x.length - 1; i >= 0; i--) {
        if (i in x !== i in y || !compare(x[i], y[i])) return false;
      }
      return true;
    }
    const plain2 = prototype === Object.prototype || prototype === null;
    let opaque = !plain2;
    if (!plain2) {
      if (x instanceof Date) {
        if (!compare(x.getTime(), y.getTime())) return false;
        opaque = false;
      }
      if (x instanceof RegExp) {
        if (String(x) !== String(y)) return false;
        opaque = false;
      }
      if (x instanceof Map) {
        const other = y;
        if (x.size !== other.size) return false;
        const rest = [];
        for (const [key, value] of x) {
          if (other.has(key)) {
            if (!compare(value, other.get(key))) return false;
          } else if (isObject(key)) rest.push([key, value]);
          else return false;
        }
        if (rest.length > 0 && !matchRest(rest, [...other].filter(([key]) => !x.has(key)))) return false;
        opaque = false;
      }
      if (x instanceof Set) {
        const other = y;
        if (x.size !== other.size) return false;
        const rest = [];
        for (const item of x) {
          if (other.has(item)) continue;
          if (!isObject(item)) return false;
          rest.push(item);
        }
        if (rest.length > 0 && !matchRest(rest, [...other].filter((item) => !x.has(item)))) return false;
        opaque = false;
      }
      const tag = Object.prototype.toString.call(x).slice(8, -1);
      if (ArrayBuffer.isView(x) || /^(?:Shared)?ArrayBuffer$/.test(tag)) {
        try {
          const bx = bytesOf(x);
          const by = bytesOf(y);
          if (bx && by) {
            return ArrayBuffer.isView(x) && !(x instanceof DataView) ? compareIndexed(x, y) : compareIndexed(bx, by);
          }
        } catch {
          return false;
        }
      }
      if (/^(?:Number|String|Boolean|BigInt|Symbol)$/.test(tag) && !isObject(x.valueOf())) {
        if (!compare(x.valueOf(), y.valueOf())) return false;
        opaque = false;
      }
      if (/^URL(?:SearchParams)?$/.test(tag) && x.toString !== Object.prototype.toString) return String(x) === String(y);
      if (x instanceof Error) {
        opaque = false;
        for (const key of ["name", "message", "cause", "errors"]) {
          if (hasOwn(x, key) !== hasOwn(y, key) || !compare(x[key], y[key])) return false;
        }
      }
    }
    const keys = Object.keys(x);
    if (keys.length !== Object.keys(y).length) return false;
    if (Object.getOwnPropertySymbols(x).length + Object.getOwnPropertySymbols(y).length > 0) {
      const enumX = enumSyms(x);
      if (enumX.length !== enumSyms(y).length) return false;
      keys.push(...enumX);
    }
    if (opaque && keys.length === 0) return false;
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i];
      if (!(typeof key === "symbol" ? isEnum(y, key) : hasOwn(y, key)) || !compare(x[key], y[key])) return false;
    }
    return true;
  };
  if (!compare(a, b)) return false;
  for (let pair = pending.pop(); pair !== void 0; pair = pending.pop()) {
    if (!compareObjects(pair[0], pair[1])) {
      if (assumed && !provisional) {
        if (!reliedOnLocal) markDifferent(pair[0], pair[1]);
        markDifferent(a, b);
      }
      return false;
    }
  }
  onEqual?.(visited);
  return true;
};
var deepEqual = (a, b) => guardDepth("deepEqual inputs", () => equalPairs(a, b, { steps: 0 }));
var isEmpty = (value) => {
  if (value === null || value === void 0) return true;
  if (typeof value === "string" || Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (isPlainObject3(value)) return Object.keys(value).length === 0;
  return false;
};
var flattenObject = (obj, options = {}) => {
  if (!isPlainObject3(obj)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be a plain object, received ${describeValue(obj)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ".", maxDepth = 32, flattenArrays = false } = options;
  if (typeof delimiter !== "string" || delimiter.length === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a non-empty string, received ${describeValue(delimiter)}`);
  }
  if (typeof maxDepth !== "number" || !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 1 through 100, received ${describeValue(maxDepth)}`);
  }
  if (typeof flattenArrays !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.flattenArrays must be a boolean, received ${describeValue(flattenArrays)}`);
  }
  const result = {};
  const seen = /* @__PURE__ */ new WeakSet();
  const visit = (node, prefix, depth) => {
    if (seen.has(node)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "obj must not contain circular references");
    }
    seen.add(node);
    try {
      if (Array.isArray(node)) {
        if (node.length === 0 || depth >= maxDepth) {
          setOwn2(result, prefix, node);
          return;
        }
        for (let i = 0; i < node.length; i++) {
          const nextKey = prefix ? `${prefix}${delimiter}${i}` : String(i);
          const value = node[i];
          if (depth < maxDepth && (isPlainObject3(value) || flattenArrays && Array.isArray(value))) {
            visit(value, nextKey, depth + 1);
          } else {
            setOwn2(result, nextKey, value);
          }
        }
        return;
      }
      const keys = Object.keys(node);
      if (keys.length === 0 && prefix !== "") {
        setOwn2(result, prefix, {});
        return;
      }
      for (const key of keys) {
        if (UNSAFE_KEYS3.has(key)) continue;
        const nextKey = prefix ? `${prefix}${delimiter}${key}` : key;
        const value = node[key];
        if (depth < maxDepth && (isPlainObject3(value) || flattenArrays && Array.isArray(value))) {
          visit(value, nextKey, depth + 1);
        } else {
          setOwn2(result, nextKey, value);
        }
      }
    } finally {
      seen.delete(node);
    }
  };
  visit(obj, "", 0);
  return result;
};
var unflattenObject = (obj, options = {}) => {
  if (!isPlainObject3(obj)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be a plain object, received ${describeValue(obj)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ".", maxDepth = 32 } = options;
  if (typeof delimiter !== "string" || delimiter.length === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a non-empty string, received ${describeValue(delimiter)}`);
  }
  if (typeof maxDepth !== "number" || !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 1 through 100, received ${describeValue(maxDepth)}`);
  }
  const root = {};
  for (const fullKey of Object.keys(obj)) {
    const parts = fullKey.split(delimiter);
    if (parts.length > maxDepth + 1) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `key "${fullKey}" exceeds maxDepth ${maxDepth}`);
    }
    const unsafe2 = parts.find((part) => UNSAFE_KEYS3.has(part));
    if (unsafe2 !== void 0) {
      throw codedTypeError("ERR_UNSAFE_KEY", `key "${fullKey}" must not contain the unsafe segment "${unsafe2}"`);
    }
    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i];
      if (!hasOwn(cursor, segment)) {
        const next = {};
        setOwn2(cursor, segment, next);
        cursor = next;
      } else {
        const existing = cursor[segment];
        if (!isPlainObject3(existing)) {
          throw codedRangeError("ERR_INVALID_ARG_VALUE", `conflicting path at "${parts.slice(0, i + 1).join(delimiter)}"`);
        }
        cursor = existing;
      }
    }
    const leaf = parts[parts.length - 1];
    if (hasOwn(cursor, leaf) && isPlainObject3(cursor[leaf])) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `conflicting path at "${fullKey}"`);
    }
    setOwn2(cursor, leaf, obj[fullKey]);
  }
  return root;
};
var diffObjects = (before, after, options = {}) => {
  if (!isPlainObject3(before)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `before must be a plain object, received ${describeValue(before)}`);
  }
  if (!isPlainObject3(after)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `after must be a plain object, received ${describeValue(after)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ".", maxDepth = 32 } = options;
  if (typeof delimiter !== "string" || delimiter.length === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a non-empty string, received ${describeValue(delimiter)}`);
  }
  if (typeof maxDepth !== "number" || !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 1 through 100, received ${describeValue(maxDepth)}`);
  }
  const diffs = [];
  const seen = /* @__PURE__ */ new WeakMap();
  const walk = (left, right, prefix, depth) => {
    if (left === right) return;
    let seenRight = seen.get(left);
    if (seenRight?.has(right)) return;
    if (!seenRight) {
      seenRight = /* @__PURE__ */ new WeakSet();
      seen.set(left, seenRight);
    }
    seenRight.add(right);
    const allKeys = [];
    for (const key of Object.keys(left)) {
      if (!UNSAFE_KEYS3.has(key)) allKeys.push(key);
    }
    for (const key of Object.keys(right)) {
      if (!UNSAFE_KEYS3.has(key) && !isEnum(left, key)) allKeys.push(key);
    }
    allKeys.sort();
    for (const key of allKeys) {
      const path = prefix ? `${prefix}${delimiter}${key}` : key;
      const inLeft = isEnum(left, key);
      const inRight = isEnum(right, key);
      if (!inLeft && inRight) {
        diffs.push({ path, kind: "added", after: right[key] });
      } else if (inLeft && !inRight) {
        diffs.push({ path, kind: "removed", before: left[key] });
      } else {
        const lVal = left[key];
        const rVal = right[key];
        if (depth < maxDepth && isPlainObject3(lVal) && isPlainObject3(rVal)) {
          walk(lVal, rVal, path, depth + 1);
        } else if (lVal !== rVal && !deepEqual(lVal, rVal)) {
          diffs.push({ path, kind: "changed", before: lVal, after: rVal });
        }
      }
    }
  };
  walk(before, after, "", 0);
  return diffs;
};

// src/modules/array/manipulation.ts
var unique = (arr, keySelector) => {
  assertArray(arr, "arr");
  if (!keySelector) {
    return [...new Set(arr)];
  }
  assertFunction(keySelector, "keySelector");
  const seen = /* @__PURE__ */ new Set();
  return arr.filter((item) => {
    const key = keySelector(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
var filterBy = (arr, predicate) => {
  assertArray(arr, "arr");
  assertFunction(predicate, "predicate");
  return arr.filter((item, index) => predicate(item, index, arr));
};
var sortBy = (arr, keySelector, order = "asc") => {
  assertArray(arr, "arr");
  assertFunction(keySelector, "keySelector");
  if (order !== "asc" && order !== "desc") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `order must be "asc" or "desc", received ${describeValue(order)}`);
  }
  const compareFn = (a, b) => {
    const cmp = defaultCompare(keySelector(a), keySelector(b));
    return order === "asc" ? cmp : -cmp;
  };
  return [...arr].sort(compareFn);
};
var chunk = (arr, size) => {
  assertArray(arr, "arr");
  assertInteger(size, "size");
  if (size < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "size must be a positive integer");
  }
  const len = arr.length;
  if (len === 0) return [];
  const count = Math.ceil(len / size);
  const result = new Array(count);
  for (let i = 0, offset = 0; i < count; i++, offset += size) {
    result[i] = arr.slice(offset, offset + size);
  }
  return result;
};
var flatten = (arr) => {
  assertArray(arr, "arr");
  return arr.flat();
};
var findIndexes = (arr, predicate) => {
  assertArray(arr, "arr");
  assertFunction(predicate, "predicate");
  return arr.reduce((indexes, item, index) => {
    if (predicate(item, index, arr)) {
      indexes.push(index);
    }
    return indexes;
  }, []);
};
var groupBy = (arr, keySelector) => {
  assertArray(arr, "arr");
  assertFunction(keySelector, "keySelector");
  const result = /* @__PURE__ */ Object.create(null);
  for (let i = 0; i < arr.length; i++) {
    if (!(i in arr)) continue;
    const item = arr[i];
    const key = String(keySelector(item));
    const bucket = result[key];
    if (bucket === void 0) {
      result[key] = [item];
    } else {
      bucket.push(item);
    }
  }
  return result;
};

// src/modules/array/collection.ts
var compact = (arr) => {
  assertArray(arr, "arr");
  return arr.filter(Boolean);
};
var compactNullish = (arr) => {
  assertArray(arr, "arr");
  return arr.filter((item) => item !== null && item !== void 0);
};
var difference = (arr, values) => {
  assertArray(arr, "arr");
  assertArray(values, "values");
  const exclude = new Set(values);
  return arr.filter((item) => !exclude.has(item));
};
var intersection = (arr, values) => {
  assertArray(arr, "arr");
  assertArray(values, "values");
  const include = new Set(values);
  return [...new Set(arr)].filter((item) => include.has(item));
};
var union = (...arrays) => {
  arrays.forEach((arr) => assertArray(arr, "arrays"));
  return [...new Set(arrays.flat())];
};
var partition = (arr, predicate) => {
  assertArray(arr, "arr");
  assertFunction(predicate, "predicate");
  const pass = [];
  const fail = [];
  arr.forEach((item, index) => (predicate(item, index) ? pass : fail).push(item));
  return [pass, fail];
};
var countBy = (arr, keySelector) => {
  assertArray(arr, "arr");
  assertFunction(keySelector, "keySelector");
  const result = /* @__PURE__ */ Object.create(null);
  for (const item of arr) {
    const key = String(keySelector(item));
    result[key] = (result[key] ?? 0) + 1;
  }
  return result;
};
var keyBy = (arr, keySelector) => {
  assertArray(arr, "arr");
  assertFunction(keySelector, "keySelector");
  const result = /* @__PURE__ */ Object.create(null);
  for (const item of arr) {
    result[String(keySelector(item))] = item;
  }
  return result;
};
var zip = (a, b) => {
  assertArray(a, "a");
  assertArray(b, "b");
  const len = Math.min(a.length, b.length);
  const pairs = new Array(len);
  for (let i = 0; i < len; i++) {
    pairs[i] = [a[i], b[i]];
  }
  return pairs;
};
var MAX_RANGE_LENGTH = 1e7;
var range = (start, end, step) => {
  assertFiniteNumber(start, "start");
  const from = end === void 0 ? 0 : start;
  const to = end === void 0 ? start : end;
  assertFiniteNumber(to, "end");
  const increment = step ?? (to >= from ? 1 : -1);
  assertFiniteNumber(increment, "step");
  if (increment === 0) throw outOfRange("step must not be 0");
  if (Math.abs(from) > Number.MAX_SAFE_INTEGER || Math.abs(to) > Number.MAX_SAFE_INTEGER) {
    throw outOfRange("start and end must not exceed 2^53 - 1 in magnitude");
  }
  if (Number.isInteger(from) && Number.isInteger(to) && Number.isInteger(increment)) {
    const length2 = Math.max(Math.ceil((to - from) / increment), 0);
    if (length2 > MAX_RANGE_LENGTH) throw outOfRange(`range would create ${length2} items; the limit is ${MAX_RANGE_LENGTH}`);
    return Array.from({ length: length2 }, (_, i) => from + i * increment);
  }
  const base = new ExactDecimal(from);
  const delta = new ExactDecimal(increment);
  const count = divideDecimals(new ExactDecimal(to).sub(base), delta, 40).ceil();
  const length = count.isNeg() ? 0 : count.toNumber();
  if (length > MAX_RANGE_LENGTH) throw outOfRange(`range would create ${length} items; the limit is ${MAX_RANGE_LENGTH}`);
  return Array.from({ length }, (_, i) => base.add(delta.mul(i)).toNumber());
};
var shuffle = (arr, random = Math.random) => {
  assertArray(arr, "arr");
  assertRandom(random);
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(draw(random) * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
};
var sample = (arr, random = Math.random) => {
  assertArray(arr, "arr");
  assertRandom(random);
  return arr.length === 0 ? void 0 : arr[Math.floor(draw(random) * arr.length)];
};
var flattenDeep = (arr, depth = Infinity) => {
  assertArray(arr, "arr");
  if (depth !== Infinity) assertInteger(depth, "depth");
  return arr.flat(depth);
};

// src/utils/timer.ts
var MAX_TIMER_DELAY = 2147483647;
var startTimer = (callback, delay) => {
  let remaining = delay;
  let timer;
  const next = () => {
    const step = Math.min(remaining, MAX_TIMER_DELAY);
    remaining -= step;
    timer = setTimeout(remaining > 0 ? next : callback, step);
  };
  next();
  return () => clearTimeout(timer);
};

// src/modules/function/index.ts
function getAbortError(signal) {
  if (signal !== void 0 && signal.reason !== void 0) return signal.reason;
  if (typeof DOMException === "function") {
    return new DOMException("This operation was aborted", "AbortError");
  }
  const error2 = new Error("This operation was aborted");
  error2.name = "AbortError";
  return error2;
}
function isAbortError(error2) {
  return typeof error2 === "object" && error2 !== null && "name" in error2 && error2.name === "AbortError";
}
async function wait(time, options = {}) {
  assertWait(time, "time");
  assertObject(options, "options");
  const { signal } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(getAbortError(signal));
      return;
    }
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const cancel = startTimer(() => {
      cleanup();
      resolve();
    }, time);
    const onAbort = () => {
      cancel();
      cleanup();
      reject(getAbortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function withRetry(fn, options = {}) {
  assertFunction(fn, "fn");
  assertObject(options, "options");
  const {
    delay: delay_ = 100,
    retryCount = 2,
    shouldRetry = () => true,
    signal
  } = options;
  return new Promise((resolve, reject) => {
    const attemptRetry = async ({ count = 0 } = {}) => {
      if (signal?.aborted) {
        reject(getAbortError(signal));
        return;
      }
      const retry = async ({ error: error2 }) => {
        const delay = typeof delay_ === "function" ? delay_({ count, error: error2 }) : delay_;
        if (delay) {
          try {
            await wait(delay, { signal });
          } catch (error3) {
            reject(error3);
            return;
          }
        }
        return attemptRetry({ count: count + 1 });
      };
      try {
        const data = await fn();
        resolve(data);
      } catch (error2) {
        if (signal?.aborted) {
          reject(getAbortError(signal));
          return;
        }
        if (isAbortError(error2)) {
          reject(error2);
          return;
        }
        if (count < retryCount && await shouldRetry({ count, error: error2 })) {
          return retry({ error: error2 });
        }
        reject(error2);
      }
    };
    void attemptRetry().catch(reject);
  });
}
var assertWait = (value, name) => {
  assertFiniteNumber(value, name);
  if (value < 0) throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be non-negative, received ${describeValue(value)}`);
};
function debounce(fn, wait2, options = {}) {
  assertFunction(fn, "fn");
  assertWait(wait2, "wait");
  assertObject(options, "options");
  const { leading = false, trailing = true } = options;
  let cancelTimer;
  let pending;
  let result;
  const invoke = () => {
    const run = pending;
    pending = void 0;
    result = run();
  };
  const debounced = function(...args) {
    const startsBurst = cancelTimer === void 0;
    pending = () => fn.apply(this, args);
    cancelTimer?.();
    cancelTimer = startTimer(() => {
      cancelTimer = void 0;
      if (trailing && pending) invoke();
      pending = void 0;
    }, wait2);
    if (leading && startsBurst) invoke();
    return result;
  };
  debounced.cancel = () => {
    cancelTimer?.();
    cancelTimer = void 0;
    pending = void 0;
  };
  debounced.flush = () => {
    if (cancelTimer !== void 0) {
      cancelTimer();
      cancelTimer = void 0;
      if (pending) invoke();
    }
    return result;
  };
  return debounced;
}
function throttle(fn, wait2, options = {}) {
  assertFunction(fn, "fn");
  assertWait(wait2, "wait");
  assertObject(options, "options");
  const { leading = true, trailing = true } = options;
  let cancelTimer;
  let lastCall = 0;
  let pending;
  let result;
  const throttled = function(...args) {
    const now = Date.now();
    if (!lastCall && !leading) lastCall = now;
    const remaining = wait2 - (now - lastCall);
    pending = () => fn.apply(this, args);
    if (remaining <= 0 || remaining > wait2) {
      cancelTimer?.();
      cancelTimer = void 0;
      lastCall = now;
      pending = void 0;
      result = fn.apply(this, args);
    } else if (cancelTimer === void 0 && trailing) {
      cancelTimer = startTimer(() => {
        cancelTimer = void 0;
        lastCall = leading ? Date.now() : 0;
        if (pending) {
          const run = pending;
          pending = void 0;
          result = run();
        }
      }, remaining);
    }
    return result;
  };
  throttled.cancel = () => {
    cancelTimer?.();
    cancelTimer = void 0;
    lastCall = 0;
    pending = void 0;
  };
  return throttled;
}
function memoize(fn, options = {}) {
  assertFunction(fn, "fn");
  assertObject(options, "options");
  const { resolver, maxSize = Infinity } = options;
  if (resolver !== void 0) assertFunction(resolver, "resolver");
  if (maxSize !== Infinity && (!Number.isInteger(maxSize) || maxSize < 1)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `maxSize must be a positive integer, received ${describeValue(maxSize)}`);
  }
  const cache = /* @__PURE__ */ new Map();
  const memoized = function(...args) {
    const key = resolver ? resolver(...args) : args[0];
    if (cache.has(key)) return cache.get(key);
    const value = fn.apply(this, args);
    cache.set(key, value);
    if (cache.size > maxSize) cache.delete(cache.keys().next().value);
    return value;
  };
  memoized.cache = cache;
  memoized.clear = () => cache.clear();
  return memoized;
}
function once(fn) {
  assertFunction(fn, "fn");
  let called = false;
  let result;
  return function(...args) {
    if (!called) {
      called = true;
      result = fn.apply(this, args);
    }
    return result;
  };
}
function createBackoffDelay(options = {}) {
  if (!options || typeof options !== "object") throw codedTypeError("ERR_INVALID_ARG_TYPE", `createBackoffDelay options must be an object, received ${describeValue(options)}`);
  const {
    baseMs = 100,
    maxMs = 3e4,
    factor = 2,
    jitter = "none",
    random = Math.random
  } = options;
  assertWait(baseMs, "baseMs");
  assertWait(maxMs, "maxMs");
  assertFiniteNumber(factor, "factor");
  if (factor < 1) throw codedRangeError("ERR_OUT_OF_RANGE", "factor must be at least 1");
  if (jitter !== "none" && jitter !== "full" && jitter !== "equal") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", 'jitter must be "none", "full", or "equal"');
  }
  assertFunction(random, "random");
  return ({ count }) => {
    if (!Number.isInteger(count) || count < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", "count must be a non-negative integer");
    }
    const raw = baseMs * factor ** count;
    const capped = Number.isFinite(raw) ? Math.min(raw, maxMs) : maxMs;
    if (jitter === "none") return capped;
    const sample2 = random();
    if (typeof sample2 !== "number" || !Number.isFinite(sample2) || sample2 < 0 || sample2 >= 1) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "random() must return a finite number in [0, 1)");
    }
    if (jitter === "full") return Math.floor(sample2 * capped);
    const half = capped / 2;
    return Math.floor(half + sample2 * half);
  };
}
function withTimeout(promise, ms, optionsOrMessage) {
  assertWait(ms, "ms");
  let message;
  let signal;
  if (typeof optionsOrMessage === "string") {
    message = optionsOrMessage;
  } else if (optionsOrMessage !== void 0) {
    if (typeof optionsOrMessage !== "object" || optionsOrMessage === null || Array.isArray(optionsOrMessage)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be a string or object, received ${describeValue(optionsOrMessage)}`);
    }
    if (optionsOrMessage.message !== void 0 && typeof optionsOrMessage.message !== "string") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.message must be a string, received ${describeValue(optionsOrMessage.message)}`);
    }
    message = optionsOrMessage.message;
    signal = optionsOrMessage.signal;
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      Promise.resolve(promise).then(() => {
      }, () => {
      });
      reject(getAbortError(signal));
      return;
    }
    let settled = false;
    const cleanup = () => {
      cancel();
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(getAbortError(signal));
    };
    const cancel = startTimer(() => {
      if (settled) return;
      settled = true;
      cleanup();
      const error2 = new Error(message ?? `Timed out after ${ms}ms`);
      error2.name = "TimeoutError";
      error2.code = "ERR_TIMEOUT";
      reject(error2);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error2) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error2);
      }
    );
  });
}

// src/modules/validator/guards.ts
function isNil(value) {
  return value === null || value === void 0;
}
function isDefined(value) {
  return value !== null && value !== void 0;
}
function isString(value) {
  return typeof value === "string";
}
function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}
function isBoolean(value) {
  return typeof value === "boolean";
}
function isFunction(value) {
  return typeof value === "function";
}
function isPromiseLike(value) {
  if (typeof value !== "object" && typeof value !== "function" || value === null) return false;
  try {
    return typeof value.then === "function";
  } catch {
    return false;
  }
}

// src/modules/validator/index.ts
var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/u;
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-([1-8])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isEmail(value) {
  if (typeof value !== "string" || value.length > 254) return false;
  if (!EMAIL_PATTERN.test(value)) return false;
  const atIndex = value.indexOf("@");
  if (atIndex <= 0) return false;
  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);
  return local.length <= 64 && !local.startsWith(".") && !local.endsWith(".") && !local.includes("..") && !domain.startsWith(".") && !domain.startsWith("-") && !domain.includes("..");
}
function isUrl(value, options = {}) {
  if (typeof value !== "string" || value.trim() !== value || value === "") return false;
  if (!options || typeof options !== "object" || Array.isArray(options)) return false;
  const { protocols = ["http:", "https:"] } = options;
  if (!Array.isArray(protocols)) return false;
  try {
    const url = new URL(value);
    return protocols.includes(url.protocol) && (url.hostname !== "" || url.protocol === "file:");
  } catch {
    return false;
  }
}
function isUuid(value, version) {
  if (typeof value !== "string") return false;
  const match = UUID_PATTERN.exec(value);
  return match !== null && (version === void 0 || Number(match[1]) === version);
}
function isValidLuhn(value) {
  if (typeof value !== "string" || value.length < 2 || value.length > 128) return false;
  let sum = 0;
  let digitCount2 = 0;
  let doubleNext = false;
  for (let i = value.length - 1; i >= 0; i--) {
    const code = value.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      if (++digitCount2 > 64) return false;
      let digit = code - 48;
      if (doubleNext) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      doubleNext = !doubleNext;
    } else if (code !== 32 && code !== 45) {
      return false;
    }
  }
  return digitCount2 >= 2 && sum % 10 === 0;
}

// src/modules/timezone/offset-format.ts
var offsetLabel = (locale, numberingSystem, seconds, long) => {
  const digits = new Intl.NumberFormat("en", { numberingSystem });
  const localize = (text) => text.replace(/\d/g, (digit) => digits.format(Number(digit)));
  const total = Math.abs(seconds) / 60;
  const hour = String(Math.floor(total / 60));
  const minute = total % 60;
  const template = getDateTimeFormat(locale, {
    numberingSystem,
    timeZone: seconds < 0 ? "Etc/GMT+11" : "Etc/GMT-11",
    timeZoneName: long || minute > 0 ? "longOffset" : "shortOffset"
  }).formatToParts(0).find(({ type }) => type === "timeZoneName")?.value ?? "";
  const [prefix = "", rest = ""] = template.split(localize("11"));
  return prefix + localize(long ? hour.padStart(2, "0") : hour) + rest.replace(localize("00"), () => localize(String(minute).padStart(2, "0")));
};
var zonedFormatter = (timeZone, locale, options) => {
  try {
    return { formatter: getDateTimeFormat(locale, { ...options, timeZone }), shift: 0 };
  } catch (error2) {
    const seconds = resolveFixedOffsetSeconds(timeZone);
    if (seconds === void 0) throw error2;
    const hours = seconds / 3600;
    const whole = Number.isInteger(hours) && hours >= -12 && hours <= 14;
    const zone = whole && hours !== 0 ? `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}` : "UTC";
    return { formatter: getDateTimeFormat(locale, { ...options, timeZone: zone }), shift: whole ? 0 : seconds };
  }
};
var zoneName = (date, timeZone, locale, style) => {
  const { formatter, shift } = zonedFormatter(timeZone, locale, { timeZoneName: style });
  if (shift !== 0) return offsetLabel(locale, formatter.resolvedOptions().numberingSystem, shift, style.startsWith("long"));
  return formatter.formatToParts(date).find(({ type }) => type === "timeZoneName")?.value ?? "";
};
var formatZoned = (date, timeZone, locale, options) => {
  const { formatter, shift } = zonedFormatter(timeZone, locale, options);
  if (shift === 0) return formatter.format(date);
  const shifted = new Date(date.getTime() + shift * 1e3);
  const text = formatter.format(shifted);
  let start = 0;
  for (const { type, value } of formatter.formatToParts(shifted)) {
    if (type === "timeZoneName") {
      const long = options.timeZoneName?.startsWith("long") ?? options.timeStyle === "full";
      return text.slice(0, start) + offsetLabel(locale, formatter.resolvedOptions().numberingSystem, shift, long) + text.slice(start + value.length);
    }
    start += value.length;
  }
  return text;
};

// src/modules/timezone/parts.ts
function utcToZonedParts(date, timeZone) {
  const parts = extractZonedParts(date, timeZone);
  return { ...parts, timeZone };
}
function isTimeZone(value) {
  if (typeof value !== "string") return false;
  try {
    assertTimeZone(value);
    return true;
  } catch {
    return false;
  }
}
function getTimeZoneOffset(date = /* @__PURE__ */ new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone, options = {}) {
  assertObject(options, "options");
  const { unit: unit2 = "minutes", direction = "utc" } = options;
  if (unit2 !== "seconds" && unit2 !== "minutes" && unit2 !== "hours") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.unit must be "seconds", "minutes", or "hours", received ${describeValue(unit2)}`);
  }
  if (direction !== "utc" && direction !== "native") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.direction must be "utc" or "native", received ${describeValue(direction)}`);
  }
  const seconds = getOffsetSeconds(date, timeZone);
  const signedSeconds = direction === "native" ? -seconds : seconds;
  const divisor = unit2 === "seconds" ? 1 : unit2 === "minutes" ? 60 : 3600;
  const offset = signedSeconds / divisor;
  return offset === 0 ? 0 : offset;
}
function getTimeZoneName(date, timeZone, locale = "en-US", style = "short") {
  assertTimeZone(timeZone);
  return zoneName(toValidDate(date), timeZone, locale, style);
}
function formatInTimeZone(date, timeZone, locale = "en-US", options = { dateStyle: "medium", timeStyle: "medium" }) {
  assertTimeZone(timeZone);
  return formatZoned(toValidDate(date), timeZone, locale, options);
}
function toCalendarDateInTimeZone(date, timeZone) {
  const parts = extractZonedParts(date, timeZone);
  if (parts.year < 0 || parts.year > 9999) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

// src/modules/timezone/dst.ts
var WALL_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;
var DAY_MS3 = 864e5;
var timeZoneRangeError = (code, message) => codedRangeError(code, message);
function assertBoundedInt(value, name, min, max) {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an integer, received ${describeValue(value)}`);
  }
  if (value < min || value > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be between ${min} and ${max}, received ${describeValue(value)}`);
  }
  return value;
}
function parseWallTime(input) {
  let year;
  let month;
  let day;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let millisecond = 0;
  if (typeof input === "string") {
    const match = WALL_TIME_RE.exec(input);
    if (!match) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "Expected offset-free ISO wall-clock date/time (YYYY-MM-DD[THH:mm[:ss[.sss]]])");
    }
    year = assertBoundedInt(Number(match[1]), "year", 0, 9999);
    month = assertBoundedInt(Number(match[2]), "month", 1, 12);
    day = assertBoundedInt(Number(match[3]), "day", 1, 31);
    hour = match[4] !== void 0 ? assertBoundedInt(Number(match[4]), "hour", 0, 23) : 0;
    minute = match[5] !== void 0 ? assertBoundedInt(Number(match[5]), "minute", 0, 59) : 0;
    second = match[6] !== void 0 ? assertBoundedInt(Number(match[6]), "second", 0, 59) : 0;
    millisecond = match[7] !== void 0 ? assertBoundedInt(Number(match[7].padEnd(3, "0")), "millisecond", 0, 999) : 0;
  } else if (input !== null && typeof input === "object" && !Array.isArray(input) && !(input instanceof Date)) {
    year = assertBoundedInt(input.year, "year", 0, 9999);
    month = assertBoundedInt(input.month, "month", 1, 12);
    day = assertBoundedInt(input.day, "day", 1, 31);
    hour = input.hour === void 0 ? 0 : assertBoundedInt(input.hour, "hour", 0, 23);
    minute = input.minute === void 0 ? 0 : assertBoundedInt(input.minute, "minute", 0, 59);
    second = input.second === void 0 ? 0 : assertBoundedInt(input.second, "second", 0, 59);
    millisecond = input.millisecond === void 0 ? 0 : assertBoundedInt(input.millisecond, "millisecond", 0, 999);
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a wall-clock parts object or offset-free ISO wall-time string, received ${describeValue(input)}`);
  }
  const wallMs = utcMsFromParts(year, month, day, hour, minute, second, millisecond);
  const probe = new Date(wallMs);
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid Gregorian calendar date: ${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  return { year, month, day, hour, minute, second, millisecond, wallMs };
}
function zonedTimeToUtc(input, timeZone, options = {}) {
  assertString(timeZone, "timeZone");
  const fixedOffset = resolveFixedOffsetSeconds(timeZone);
  if (fixedOffset === void 0) getOffsetFormatter(timeZone);
  assertObject(options, "options");
  const disambiguation = options.disambiguation ?? "compatible";
  if (disambiguation !== "compatible" && disambiguation !== "earlier" && disambiguation !== "later" && disambiguation !== "reject") {
    throw codedRangeError(
      "ERR_INVALID_ARG_VALUE",
      `options.disambiguation must be "compatible", "earlier", "later", or "reject", received ${describeValue(disambiguation)}`
    );
  }
  const wall = parseWallTime(input);
  const { year, month, day, hour, minute, second, millisecond, wallMs } = wall;
  if (fixedOffset !== void 0) {
    return new Date(wallMs - fixedOffset * 1e3);
  }
  const off0 = getOffsetSeconds(wallMs, timeZone);
  const approxUtc = wallMs - off0 * 1e3;
  const probeOffsets = /* @__PURE__ */ new Set([
    off0,
    getOffsetSeconds(approxUtc, timeZone),
    getOffsetSeconds(approxUtc - DAY_MS3, timeZone),
    getOffsetSeconds(approxUtc + DAY_MS3, timeZone),
    getOffsetSeconds(approxUtc - 2 * DAY_MS3, timeZone),
    getOffsetSeconds(approxUtc + 2 * DAY_MS3, timeZone)
  ]);
  const matched = /* @__PURE__ */ new Set();
  for (const offset of probeOffsets) {
    const candidateMs = wallMs - offset * 1e3;
    const roundTrip = utcToZonedParts(candidateMs, timeZone);
    if (roundTrip.year === year && roundTrip.month === month && roundTrip.day === day && roundTrip.hour === hour && roundTrip.minute === minute && roundTrip.second === second && roundTrip.millisecond === millisecond) {
      matched.add(candidateMs);
    }
  }
  const sorted = [...matched].sort((a, b) => a - b);
  if (sorted.length === 1) return new Date(sorted[0]);
  if (sorted.length >= 2) {
    if (disambiguation === "reject") {
      throw timeZoneRangeError("ERR_AMBIGUOUS_TIME", `Ambiguous wall-clock time in ${timeZone} due to DST fold`);
    }
    return new Date(disambiguation === "later" ? sorted[sorted.length - 1] : sorted[0]);
  }
  if (disambiguation === "reject") {
    throw timeZoneRangeError("ERR_NONEXISTENT_TIME", `Non-existent wall-clock time in ${timeZone} due to DST gap`);
  }
  const offBefore = getOffsetSeconds(approxUtc - 2 * DAY_MS3, timeZone);
  const offAfter = getOffsetSeconds(approxUtc + 2 * DAY_MS3, timeZone);
  return new Date(wallMs - (disambiguation === "earlier" ? offAfter : offBefore) * 1e3);
}
function startOfDayInTimeZone(date, timeZone) {
  const parts = utcToZonedParts(date, timeZone);
  return zonedTimeToUtc(
    { year: parts.year, month: parts.month, day: parts.day, hour: 0, minute: 0, second: 0, millisecond: 0 },
    timeZone,
    { disambiguation: "compatible" }
  );
}
function endOfDayInTimeZone(date, timeZone) {
  const parts = utcToZonedParts(date, timeZone);
  if (parts.year === 9999 && parts.month === 12 && parts.day === 31) {
    return zonedTimeToUtc(
      { year: 9999, month: 12, day: 31, hour: 23, minute: 59, second: 59, millisecond: 999 },
      timeZone,
      { disambiguation: "later" }
    );
  }
  const nextUtc = new Date(utcMsFromParts(parts.year, parts.month, parts.day + 1, 0, 0, 0, 0));
  const nextStart = zonedTimeToUtc(
    {
      year: nextUtc.getUTCFullYear(),
      month: nextUtc.getUTCMonth() + 1,
      day: nextUtc.getUTCDate(),
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0
    },
    timeZone,
    { disambiguation: "compatible" }
  );
  return new Date(nextStart.getTime() - 1);
}

// src/modules/date/index.ts
var checked = (date, what) => {
  if (Number.isNaN(date.getTime())) throw codedRangeError("ERR_OUT_OF_RANGE", `${what} is outside the range of dates JavaScript can represent`);
  return date;
};
var daysInLocalMonth = (year, month) => {
  const result = /* @__PURE__ */ new Date(0);
  result.setHours(0, 0, 0, 0);
  result.setFullYear(year, month + 1, 0);
  return result.getDate();
};
function addDays(date, amount) {
  assertInteger(amount, "amount");
  const result = new Date(toValidDate(date));
  result.setDate(result.getDate() + amount);
  return checked(result, "Result");
}
function addMonths(date, amount) {
  assertInteger(amount, "amount");
  const result = new Date(toValidDate(date));
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + amount);
  const lastDay = daysInLocalMonth(result.getFullYear(), result.getMonth());
  result.setDate(Math.min(day, lastDay));
  return checked(result, "Result");
}
function addWeeks(date, amount) {
  assertInteger(amount, "amount");
  return addDays(date, amount * 7);
}
function subDays(date, amount) {
  assertInteger(amount, "amount");
  return addDays(date, -amount);
}
function subWeeks(date, amount) {
  assertInteger(amount, "amount");
  return addWeeks(date, -amount);
}
function subMonths(date, amount) {
  assertInteger(amount, "amount");
  return addMonths(date, -amount);
}
function addYears(date, amount) {
  assertInteger(amount, "amount");
  return addMonths(date, amount * 12);
}
function subYears(date, amount) {
  assertInteger(amount, "amount");
  return addYears(date, -amount);
}
function startOfDay(date) {
  const result = new Date(toValidDate(date));
  result.setHours(0, 0, 0, 0);
  return result;
}
function endOfDay(date) {
  const result = new Date(toValidDate(date));
  result.setHours(23, 59, 59, 999);
  return result;
}
var weekStartsOnOf = (options) => {
  assertObject(options, "options");
  const weekStartsOn = options.weekStartsOn ?? 0;
  assertInteger(weekStartsOn, "options.weekStartsOn");
  if (weekStartsOn < 0 || weekStartsOn > 6) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.weekStartsOn must be an integer from 0 through 6, received ${describeValue(weekStartsOn)}`);
  }
  return weekStartsOn;
};
function startOfWeek2(date, options = {}) {
  const result = startOfDay(date);
  const offset = (result.getDay() - weekStartsOnOf(options) + 7) % 7;
  result.setDate(result.getDate() - offset);
  return result;
}
function endOfWeek(date, options = {}) {
  const result = startOfWeek2(date, options);
  result.setDate(result.getDate() + 6);
  return endOfDay(result);
}
function startOfISOWeek(date) {
  return startOfWeek2(date, { weekStartsOn: 1 });
}
function endOfISOWeek(date) {
  return endOfWeek(date, { weekStartsOn: 1 });
}
function startOfMonth(date) {
  const result = startOfDay(date);
  result.setDate(1);
  return result;
}
function endOfMonth(date) {
  const result = startOfMonth(date);
  result.setMonth(result.getMonth() + 1, 0);
  return endOfDay(result);
}
function startOfYear(date) {
  const result = startOfDay(date);
  result.setMonth(0, 1);
  return result;
}
function endOfYear(date) {
  const result = startOfYear(date);
  result.setFullYear(result.getFullYear() + 1);
  result.setMilliseconds(-1);
  return result;
}
function differenceInCalendarDays(later, earlier) {
  const a = toValidDate(later);
  const b = toValidDate(earlier);
  return epochDay(a.getFullYear(), a.getMonth(), a.getDate()) - epochDay(b.getFullYear(), b.getMonth(), b.getDate());
}
function isBefore(date, dateToCompare) {
  return toValidDate(date).getTime() < toValidDate(dateToCompare).getTime();
}
function isAfter(date, dateToCompare) {
  return toValidDate(date).getTime() > toValidDate(dateToCompare).getTime();
}
function isEqualDate(date, dateToCompare) {
  return toValidDate(date).getTime() === toValidDate(dateToCompare).getTime();
}
function isSameDay(dateLeft, dateRight) {
  const left = toValidDate(dateLeft);
  const right = toValidDate(dateRight);
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
}
function isSameMonth(dateLeft, dateRight) {
  const left = toValidDate(dateLeft);
  const right = toValidDate(dateRight);
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth();
}
function isSameYear(dateLeft, dateRight) {
  return toValidDate(dateLeft).getFullYear() === toValidDate(dateRight).getFullYear();
}
var nowOf = (options) => {
  assertObject(options, "options");
  return toValidDate(options.now ?? /* @__PURE__ */ new Date());
};
function isToday(date, options = {}) {
  return isSameDay(date, nowOf(options));
}
function isYesterday(date, options = {}) {
  return isSameDay(date, subDays(nowOf(options), 1));
}
function isTomorrow(date, options = {}) {
  return isSameDay(date, addDays(nowOf(options), 1));
}
function isWithinInterval(date, interval) {
  if (typeof interval !== "object" || interval === null) throw codedTypeError("ERR_INVALID_ARG_TYPE", `interval must be an object with start and end dates, received ${describeValue(interval)}`);
  const value = toValidDate(date).getTime();
  const start = toValidDate(interval.start).getTime();
  const end = toValidDate(interval.end).getTime();
  if (start > end) throw codedRangeError("ERR_INVALID_ARG_VALUE", "interval.start must be before or equal to interval.end");
  return value >= start && value <= end;
}
var sign2 = (value) => value === 0 ? 0 : value < 0 ? -1 : 1;
function differenceInDays(later, earlier) {
  const end = toValidDate(later);
  const start = toValidDate(earlier);
  const direction = sign2(end.getTime() - start.getTime());
  if (direction === 0) return 0;
  const calendarDays = Math.abs(differenceInCalendarDays(end, start));
  const candidate = addDays(start, direction * calendarDays);
  const partial = direction > 0 ? candidate.getTime() > end.getTime() : candidate.getTime() < end.getTime();
  const result = direction * (calendarDays - Number(partial));
  return result === 0 ? 0 : result;
}
function differenceInCalendarMonths(later, earlier) {
  const end = toValidDate(later);
  const start = toValidDate(earlier);
  return (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
}
function differenceInMonths(later, earlier) {
  const end = toValidDate(later);
  const start = toValidDate(earlier);
  const months = differenceInCalendarMonths(end, start);
  const direction = sign2(months);
  if (direction === 0) return 0;
  const candidate = addMonths(start, months);
  const partial = direction > 0 ? candidate.getTime() > end.getTime() : candidate.getTime() < end.getTime();
  const result = months - direction * Number(partial);
  return result === 0 ? 0 : result;
}
function differenceInYears(later, earlier) {
  const end = toValidDate(later);
  const start = toValidDate(earlier);
  const years = end.getFullYear() - start.getFullYear();
  const direction = sign2(years);
  if (direction === 0) return 0;
  const candidate = addYears(start, years);
  const partial = direction > 0 ? candidate.getTime() > end.getTime() : candidate.getTime() < end.getTime();
  const result = years - direction * Number(partial);
  return result === 0 ? 0 : result;
}
function getDaysInMonth(date) {
  const value = toValidDate(date);
  return daysInLocalMonth(value.getFullYear(), value.getMonth());
}
function getDayOfYear(date) {
  const value = toValidDate(date);
  return epochDay(value.getFullYear(), value.getMonth(), value.getDate()) - epochDay(value.getFullYear(), 0, 1) + 1;
}
function isLeapYear2(date) {
  const year = toValidDate(date).getFullYear();
  return year % 400 === 0 || year % 4 === 0 && year % 100 !== 0;
}
var parseInterval = (interval, name) => {
  if (typeof interval !== "object" || interval === null) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an object with start and end dates, received ${describeValue(interval)}`);
  }
  const start = toValidDate(interval.start).getTime();
  const end = toValidDate(interval.end).getTime();
  if (start > end) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name}.start must be before or equal to ${name}.end`);
  }
  return [start, end];
};
function areIntervalsOverlapping(left, right, options = {}) {
  if (typeof options !== "object" || options === null) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { inclusive = false } = options;
  if (typeof inclusive !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.inclusive must be a boolean, received ${describeValue(inclusive)}`);
  }
  const [lStart, lEnd] = parseInterval(left, "left");
  const [rStart, rEnd] = parseInterval(right, "right");
  return inclusive ? lStart <= rEnd && rStart <= lEnd : lStart < rEnd && rStart < lEnd;
}
function clampDate(date, interval) {
  const value = toValidDate(date).getTime();
  const [start, end] = parseInterval(interval, "interval");
  return new Date(Math.min(Math.max(value, start), end));
}
var MAX_INTERVAL_DAYS = 1e6;
function eachDayOfInterval(interval, options = {}) {
  if (typeof options !== "object" || options === null) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { step = 1 } = options;
  assertInteger(step, "options.step");
  if (step < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.step must be a positive integer, received ${describeValue(step)}`);
  }
  parseInterval(interval, "interval");
  const start = startOfDay(interval.start);
  const end = startOfDay(interval.end);
  const totalDays = differenceInCalendarDays(end, start);
  const count = Math.floor(totalDays / step) + 1;
  if (count > MAX_INTERVAL_DAYS) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `interval spans ${count} steps, exceeding maximum of ${MAX_INTERVAL_DAYS}`);
  }
  const result = new Array(count);
  for (let i = 0; i < count; i++) {
    result[i] = addDays(start, i * step);
  }
  return result;
}

// src/modules/runtime/index.ts
var globalObject = () => globalThis;
function isBrowser() {
  const windowLike = globalObject()["window"];
  return typeof windowLike === "object" && windowLike !== null && typeof windowLike.document === "object";
}
function hasDOM() {
  const documentLike = globalObject()["document"];
  return typeof documentLike === "object" && documentLike !== null && typeof documentLike.createElement === "function";
}
function isWebWorker() {
  const workerGlobalScope = globalObject()["WorkerGlobalScope"];
  const selfLike = globalObject()["self"];
  return typeof workerGlobalScope === "function" && typeof selfLike === "object" && selfLike !== null && selfLike instanceof workerGlobalScope;
}
function isNode() {
  const processLike = globalObject()["process"];
  return typeof processLike?.versions?.node === "string";
}
var isBun = () => typeof globalObject()["Bun"] === "object" && globalObject()["Bun"] !== null;
function isClient() {
  return isBrowser() || isWebWorker();
}
function isServer() {
  return isNode() || isBun();
}

// src/modules/money/core.ts
var ROUNDING_MODES2 = [
  "up",
  "down",
  "ceil",
  "floor",
  "half-up",
  "half-down",
  "half-even"
];
function assertRoundingMode(mode) {
  if (mode !== void 0 && !ROUNDING_MODES2.includes(mode)) {
    throw outOfRange(`Invalid roundingMode: ${describeValue(mode)}`);
  }
}
var POW10_SCALE = [
  1n,
  10n,
  100n,
  1000n,
  10000n,
  100000n,
  1000000n,
  10000000n,
  100000000n,
  1000000000n,
  10000000000n,
  100000000000n,
  1000000000000n,
  10000000000000n,
  100000000000000n,
  1000000000000000n,
  10000000000000000n,
  100000000000000000n,
  1000000000000000000n
];
var MAX_FAST_RENDER = 9007199254740991n;
var scaleCache = /* @__PURE__ */ new Map();
var PLAIN_SHORT_MONEY = /^[+-]?\d{1,30}(?:\.\d{1,18})?$/;
function scale2(options) {
  if (!options || typeof options.currency !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `currency must be a string, received ${describeValue(options?.currency)}`);
  }
  const code = options.currency.toUpperCase();
  const custom = options.fractionDigits;
  if (custom !== void 0) {
    if (typeof custom !== "number") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `fractionDigits must be a number, received ${describeValue(custom)}`);
    }
    if (!Number.isInteger(custom) || custom < 0 || custom > 18) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `fractionDigits must be an integer from 0 through 18, received ${describeValue(custom)}`);
    }
  }
  assertRoundingMode(options.roundingMode);
  if (!isSupportedCurrency(code)) {
    if (custom === void 0) throw outOfRange(`Unsupported currency: ${describeValue(options.currency)}`);
    if (!/^[A-Z]{3}$/.test(code)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `currency must be a three-letter code, received ${describeValue(options.currency)}`);
    }
    return custom;
  }
  let digits = scaleCache.get(code);
  if (digits === void 0) {
    digits = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
    scaleCache.set(code, digits);
  }
  if (custom !== void 0 && custom !== digits) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `fractionDigits ${custom} conflicts with the standard scale ${digits} of ${code}`);
  }
  return digits;
}
function decimalToRatio(d) {
  return guardBigInt(() => {
    const signed = d.neg ? -d.c : d.c;
    if (d.x >= 0) {
      const factor = d.x <= 18 ? POW10_SCALE[d.x] : 10n ** BigInt(d.x);
      return [signed * factor, 1n];
    }
    const shift = -d.x;
    const denom = shift <= 18 ? POW10_SCALE[shift] : 10n ** BigInt(shift);
    return [signed, denom];
  });
}
function ratio(value, name) {
  return decimalToRatio(toDecimal(value, name));
}
function decimalToMinorUnits(d, digits, mode) {
  if (d.c === 0n) return 0n;
  if (d.e + digits > MAX_EXPONENT2) {
    throw new NumericRangeError("ERR_OVERFLOW", "Money result exceeds supported decimal precision range");
  }
  const shift = d.x + digits;
  if (shift >= 0) {
    const factor = shift <= 18 ? POW10_SCALE[shift] : 10n ** BigInt(shift);
    return checkBigInt(d.c * factor, "Money result");
  }
  const drop2 = -shift;
  const divisor = drop2 <= 18 ? POW10_SCALE[drop2] : 10n ** BigInt(drop2);
  return rounded(d.c, divisor, mode);
}
function gcdBigInt(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}
function rounded(n, d, mode) {
  const neg = n < 0n;
  const absN = neg ? -n : n;
  let q = absN / d;
  const r = absN % d;
  if (r !== 0n) {
    if (mode === void 0) throw outOfRange("Amount exceeds currency precision; provide roundingMode");
    let roundAway = false;
    if (mode === "up") {
      roundAway = true;
    } else if (mode === "ceil") {
      roundAway = !neg;
    } else if (mode === "floor") {
      roundAway = neg;
    } else if (mode === "half-up" || mode === "half-down" || mode === "half-even") {
      const twiceRem = r * 2n;
      if (twiceRem > d) {
        roundAway = true;
      } else if (twiceRem === d) {
        roundAway = mode === "half-up" || mode === "half-even" && q % 2n !== 0n;
      }
    }
    if (roundAway) q++;
  }
  return checkBigInt(neg ? -q : q, "Money result");
}
function render(value, digits) {
  if (value >= 0n && value <= MAX_FAST_RENDER) {
    if (digits === 2) {
      const n = Number(value);
      const cents = n % 100;
      const whole = (n - cents) / 100;
      return cents < 10 ? `${whole}.0${cents}` : `${whole}.${cents}`;
    }
    if (digits === 0) return String(Number(value));
  }
  checkBigInt(value, "Money result");
  const text = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  return (value < 0n ? "-" : "") + (digits ? text.slice(0, -digits) + "." + text.slice(-digits) : text);
}
function toMinorUnits(amount, options) {
  const digits = scale2(options);
  if (typeof amount === "string" && amount.length <= 36 && PLAIN_SHORT_MONEY.test(amount)) {
    const dot = amount.indexOf(".");
    const fracLen = dot === -1 ? 0 : amount.length - dot - 1;
    if (fracLen <= digits) {
      const sign3 = amount.charCodeAt(0) === 45 ? -1n : 1n;
      const start = amount.charCodeAt(0) === 45 || amount.charCodeAt(0) === 43 ? 1 : 0;
      const intPart = dot === -1 ? amount.slice(start) : amount.slice(start, dot);
      const fracPart = dot === -1 ? "" : amount.slice(dot + 1);
      const padded = intPart + fracPart + (digits > fracLen ? "0".repeat(digits - fracLen) : "");
      const units = BigInt(padded);
      return units === 0n ? 0n : sign3 * units;
    }
  }
  const [n, d] = ratio(amount, "amount");
  const factor = POW10_SCALE[digits];
  return guardBigInt(() => rounded(n * factor, d, options.roundingMode));
}
function fromMinorUnits(amount, options) {
  const digits = scale2(options);
  if (typeof amount !== "bigint" && (typeof amount !== "string" || !/^[+-]?\d+$/.test(amount))) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `minor units must be bigint or integer string, received ${describeValue(amount)}`);
  }
  const value = toDecimal(amount, "amount").toBigInt();
  return render(value, digits);
}
function roundMoney(amount, options) {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `roundMoney options must be an object, received ${describeValue(options)}`);
  }
  if (options.roundingMode === void 0) throw outOfRange("roundingMode is required for roundMoney");
  const digits = scale2(options);
  return render(toMinorUnits(amount, options), digits);
}

// src/modules/money/arithmetic.ts
function addMoney(a, b, options) {
  const digits = scale2(options);
  const left = toMinorUnits(a, options);
  const right = toMinorUnits(b, options);
  return guardBigInt(() => render(left + right, digits));
}
function subtractMoney(a, b, options) {
  const digits = scale2(options);
  const left = toMinorUnits(a, options);
  const right = toMinorUnits(b, options);
  return guardBigInt(() => render(left - right, digits));
}
function sumMoney(amounts, options) {
  const digits = scale2(options);
  if (!Array.isArray(amounts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  }
  let total = 0n;
  for (let i = 0; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    total = guardBigInt(() => total + toMinorUnits(amounts[i], options));
  }
  return render(total, digits);
}
function compareMoney(a, b, options) {
  const left = toMinorUnits(a, options);
  const right = toMinorUnits(b, options);
  return left < right ? -1 : left > right ? 1 : 0;
}
function multiplyMoney(amount, factor, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(factor, "factor");
  return guardBigInt(() => render(rounded(units * n, d, options.roundingMode ?? "half-even"), digits));
}
function prorateMoney(amount, used, total, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  const [un, ud] = ratio(used, "used");
  const [tn, td] = ratio(total, "total");
  if (un < 0n) throw codedRangeError("ERR_OUT_OF_RANGE", `used must be non-negative, received ${describeValue(used)}`);
  if (tn <= 0n) throw codedRangeError("ERR_OUT_OF_RANGE", `total must be positive, received ${describeValue(total)}`);
  return guardBigInt(
    () => render(rounded(units * un * td, ud * tn, options.roundingMode ?? "half-even"), digits)
  );
}
function prorateByDays(amount, activeDays, totalDays, options) {
  assertInteger(activeDays, "activeDays");
  assertInteger(totalDays, "totalDays");
  if (totalDays < 1 || totalDays > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `totalDays must be a positive safe integer, received ${describeValue(totalDays)}`);
  }
  if (activeDays < 0 || activeDays > totalDays) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `activeDays must be between 0 and totalDays (${totalDays}), received ${describeValue(activeDays)}`);
  }
  return prorateMoney(amount, activeDays, totalDays, options);
}
function absMoney(amount, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  return render(units < 0n ? -units : units, digits);
}
function negateMoney(amount, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  return render(units === 0n ? 0n : -units, digits);
}
function minMoney(amounts, options) {
  const digits = scale2(options);
  if (!Array.isArray(amounts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  }
  if (amounts.length === 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "amounts must not be empty");
  }
  if (!(0 in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
  let best = toMinorUnits(amounts[0], options);
  for (let i = 1; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    const current = toMinorUnits(amounts[i], options);
    if (current < best) best = current;
  }
  return render(best, digits);
}
function maxMoney(amounts, options) {
  const digits = scale2(options);
  if (!Array.isArray(amounts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  }
  if (amounts.length === 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "amounts must not be empty");
  }
  if (!(0 in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
  let best = toMinorUnits(amounts[0], options);
  for (let i = 1; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    const current = toMinorUnits(amounts[i], options);
    if (current > best) best = current;
  }
  return render(best, digits);
}
function isZeroMoney(amount, options) {
  return toMinorUnits(amount, options) === 0n;
}
function isPositiveMoney(amount, options) {
  return toMinorUnits(amount, options) > 0n;
}
function isNegativeMoney(amount, options) {
  return toMinorUnits(amount, options) < 0n;
}
function percentageOfMoney(amount, percent, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(percent, "percent");
  return guardBigInt(() => render(rounded(units * n, d * 100n, options.roundingMode ?? "half-even"), digits));
}

// src/modules/money/allocation.ts
function compareRemainderDescThenIndexAsc(a, b) {
  if (a.remainder > b.remainder) return -1;
  if (a.remainder < b.remainder) return 1;
  return a.index - b.index;
}
function allocateMoney(amount, ratios, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  if (!Array.isArray(ratios) || ratios.length === 0) throw outOfRange("ratios must be nonempty");
  const parsed = Array.from(ratios, (v) => toDecimal(v, "ratio"));
  if (parsed.some((v) => v.neg && !v.isZero())) throw outOfRange("ratios must be nonnegative");
  const minExponent = parsed.reduce((min, v) => Math.min(min, v.x), 0);
  return guardBigInt(() => {
    const weights = parsed.map((v) => v.c * 10n ** BigInt(v.x - minExponent));
    const totalWeight = weights.reduce((acc, weight) => acc + weight, 0n);
    if (totalWeight === 0n) throw outOfRange("ratio total must be positive");
    const isNegative = units < 0n;
    const magnitude = isNegative ? -units : units;
    const shares = weights.map((weight) => magnitude * weight / totalWeight);
    const allocatedBase = shares.reduce((acc, share) => acc + share, 0n);
    let remainingUnits = magnitude - allocatedBase;
    const rankedRemainders = weights.map((weight, index) => ({ index, remainder: magnitude * weight % totalWeight })).sort(compareRemainderDescThenIndexAsc);
    for (const entry of rankedRemainders) {
      if (remainingUnits === 0n) break;
      shares[entry.index] = shares[entry.index] + 1n;
      remainingUnits--;
    }
    return shares.map((share) => render(isNegative ? -share : share, digits));
  });
}
function splitMoney(amount, parts, options) {
  const digits = scale2(options);
  if (typeof parts !== "number" || !Number.isInteger(parts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `parts must be an integer, received ${describeValue(parts)}`);
  }
  if (parts < 1 || parts > 1e6) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `parts must be an integer from 1 through 1000000, received ${describeValue(parts)}`);
  }
  const total = toMinorUnits(amount, options);
  const count = BigInt(parts);
  const base = total / count;
  const rem = total % count;
  const step = rem >= 0n ? 1n : -1n;
  const extra = Number(rem < 0n ? -rem : rem);
  const out = new Array(parts);
  for (let i = 0; i < parts; i++) {
    out[i] = render(i < extra ? base + step : base, digits);
  }
  return out;
}

// src/modules/money/tax-discount.ts
function calculateTax(amount, rate, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(rate, "rate");
  if (n < 0n || !["inclusive", "exclusive"].includes(options.mode)) {
    throw outOfRange("Invalid tax options");
  }
  const mode = options.roundingMode ?? "half-even";
  return guardBigInt(() => {
    const subtotal = options.mode === "inclusive" ? rounded(units * d, d + n, mode) : units;
    const tax = options.mode === "inclusive" ? units - subtotal : rounded(units * n, d, mode);
    return {
      subtotal: render(subtotal, digits),
      tax: render(tax, digits),
      total: render(subtotal + tax, digits)
    };
  });
}
function applyDiscount(amount, discount, options) {
  const digits = scale2(options);
  const units = toMinorUnits(amount, options);
  const original = toDecimal(amount, "amount");
  if (original.neg && !original.isZero() || !discount || !["fixed", "percentage"].includes(discount.type)) {
    throw outOfRange("Invalid discount");
  }
  const [n, d] = ratio(discount.value, "discount");
  if (n < 0n || discount.type === "percentage" && n > 100n * d) {
    throw outOfRange("Invalid discount value");
  }
  return guardBigInt(() => {
    if (discount.type === "fixed" && toDecimal(discount.value, "discount").gt(original)) {
      throw outOfRange("Discount exceeds original amount");
    }
    const reduction = discount.type === "fixed" ? toMinorUnits(discount.value, options) : rounded(units * n, d * 100n, options.roundingMode ?? "half-even");
    if (reduction > units) throw outOfRange("Discount exceeds original amount");
    return {
      original: render(units, digits),
      discount: render(reduction, digits),
      final: render(units - reduction, digits)
    };
  });
}

// src/modules/money/conversion.ts
function convertMoney(amount, rate, options) {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `convertMoney options must be an object, received ${describeValue(options)}`);
  }
  const fromOptions = { currency: options.from };
  if (options.roundingMode !== void 0) fromOptions.roundingMode = options.roundingMode;
  if (options.fromFractionDigits !== void 0) fromOptions.fractionDigits = options.fromFractionDigits;
  const toOptions = { currency: options.to };
  if (options.roundingMode !== void 0) toOptions.roundingMode = options.roundingMode;
  if (options.toFractionDigits !== void 0) toOptions.fractionDigits = options.toFractionDigits;
  const fromDigits = scale2(fromOptions);
  const toDigits = scale2(toOptions);
  const fromUnits = toMinorUnits(amount, fromOptions);
  const [n, d] = ratio(rate, "rate");
  if (n <= 0n) throw outOfRange("Exchange rate must be positive");
  return guardBigInt(() => {
    const numerator = fromUnits * n * POW10_SCALE[toDigits];
    const denominator = d * POW10_SCALE[fromDigits];
    return render(rounded(numerator, denominator, options.roundingMode ?? "half-even"), toDigits);
  });
}

// src/modules/money/format.ts
var MONEY_FORMAT_CACHE_LIMIT = 64;
var moneyFormatCache = /* @__PURE__ */ new Map();
var lastMoneyFormatKey;
function formatMoney(amount, options) {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `formatMoney options must be an object, received ${describeValue(options)}`);
  }
  const digits = scale2(options);
  const fixed = render(toMinorUnits(amount, options), digits);
  const code = options.currency.toUpperCase();
  const locale = options.locale ?? "en-US";
  const intlValue = toCanonicalIntlNumber(fixed, "amount");
  if (typeof locale === "string" && options.currencyDisplay === void 0 && options.currencySign === void 0 && options.useGrouping === void 0) {
    const fastKey = `${locale}\0${code}\0${digits}`;
    let formatter = moneyFormatCache.get(fastKey);
    if (formatter !== void 0) {
      if (lastMoneyFormatKey !== fastKey) {
        moneyFormatCache.delete(fastKey);
        moneyFormatCache.set(fastKey, formatter);
        lastMoneyFormatKey = fastKey;
      }
      return formatter.format(intlValue);
    }
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
    moneyFormatCache.set(fastKey, formatter);
    lastMoneyFormatKey = fastKey;
    if (moneyFormatCache.size > MONEY_FORMAT_CACHE_LIMIT) {
      const oldestKey = moneyFormatCache.keys().next().value;
      if (oldestKey !== void 0) moneyFormatCache.delete(oldestKey);
    }
    return formatter.format(intlValue);
  }
  const formatOptions = {
    style: "currency",
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  };
  if (options.currencyDisplay !== void 0) formatOptions.currencyDisplay = options.currencyDisplay;
  if (options.currencySign !== void 0) formatOptions.currencySign = options.currencySign;
  if (options.useGrouping !== void 0) formatOptions.useGrouping = options.useGrouping;
  return getNumberFormat(locale, formatOptions).format(intlValue);
}

// src/modules/money/finance-internal.ts
var FIN_WORK_PRECISION = 60;
var FIN_ONE = /* @__PURE__ */ new Decimal("1");
var FIN_HALF = /* @__PURE__ */ new Decimal("0.5");
var FIN_BOUNDARY_MARGIN = /* @__PURE__ */ new Decimal("1e-15");
var FIN_ONE_MINUS_MARGIN = /* @__PURE__ */ new Decimal("0.999999999999999");
var MAX_RATIONAL_RATE_SCALE = 2e3;
var FAST_RATIONAL_BIT_BUDGET = 32768;
var MAX_RATIONAL_BIT_BUDGET = 262144;
function bigIntBitLength(value) {
  return value === 0n ? 0 : value.toString(16).length * 4;
}
function bigIntUpperDigitCount(value) {
  if (value <= MAX_FAST_RENDER) return String(Number(value)).length;
  return Math.ceil(bigIntBitLength(value) * 0.30103) + 1;
}
function roundPositiveSubTenth(mode) {
  return mode === "up" || mode === "ceil" ? 1n : 0n;
}
function isStrictlySubTenthInterest(balanceMinor, rateDec) {
  return bigIntUpperDigitCount(balanceMinor) + rateDec.e <= -2;
}
function isSafelyAwayFromRoundingBoundary(exactInMinorUnits) {
  const integerPart = exactInMinorUnits.toDecimalPlaces(0, 1);
  const frac = exactInMinorUnits.sub(integerPart);
  if (frac.lt(FIN_BOUNDARY_MARGIN) || frac.gt(FIN_ONE_MINUS_MARGIN)) {
    return false;
  }
  const distToHalf = frac.sub(FIN_HALF);
  const absDistToHalf = distToHalf.isNeg() ? distToHalf.negated() : distToHalf;
  return absDistToHalf.gt(FIN_BOUNDARY_MARGIN);
}
function tryReducePeriodRate(rateDec, periodsPerYear) {
  if (rateDec.x < -MAX_RATIONAL_RATE_SCALE || rateDec.x > MAX_RATIONAL_RATE_SCALE) {
    return void 0;
  }
  const [rawRateNum, rateDen] = decimalToRatio(rateDec);
  const rawPeriodDen = rateDen * periodsPerYear;
  const g = gcdBigInt(rawRateNum, rawPeriodDen);
  return [rawRateNum / g, rawPeriodDen / g];
}
function evaluateWithAdaptivePrecision(initialPrec, digits, mode, evaluateAt, fallbackRational, precisionLossMessage) {
  const scaleFactor = Decimal.from(false, 1n, digits);
  let workPrec = initialPrec;
  while (workPrec <= MAX_PRECISION) {
    const exact = evaluateAt(workPrec);
    if (exact !== void 0) {
      const scaled = exact.mul(scaleFactor);
      if (scaled.e + 20 < workPrec && isSafelyAwayFromRoundingBoundary(scaled)) {
        return decimalToMinorUnits(exact, digits, mode);
      }
    }
    if (workPrec >= MAX_PRECISION) break;
    workPrec = Math.min(MAX_PRECISION, workPrec * 2);
  }
  const rationalResult = fallbackRational();
  if (rationalResult !== void 0) return rationalResult;
  throw new NumericRangeError("ERR_PRECISION_LOSS", precisionLossMessage);
}

// src/modules/money/compound-interest.ts
function computeCompoundTotalMinor(principalMinor, rateDec, yearsDec, compoundsPerYear, totalPeriods, digits, mode) {
  const principalDigits = bigIntUpperDigitCount(principalMinor);
  if (rateDec.e + yearsDec.e <= -4 && principalDigits + rateDec.e + yearsDec.e <= -4) {
    return checkBigInt(principalMinor + roundPositiveSubTenth(mode), "Money result");
  }
  if (rateDec.e > 0 && rateDec.e * totalPeriods > MAX_EXPONENT2) {
    throw new NumericRangeError("ERR_OVERFLOW", "compoundInterest result exceeds supported decimal precision range");
  }
  const reduced = tryReducePeriodRate(rateDec, BigInt(compoundsPerYear));
  const evalRational = (budget) => {
    if (reduced === void 0) return void 0;
    const [a, b] = reduced;
    const ab = a + b;
    if (bigIntBitLength(ab) * totalPeriods > budget) return void 0;
    const nBig = BigInt(totalPeriods);
    return rounded(principalMinor * ab ** nBig, b ** nBig, mode);
  };
  const fastRational = evalRational(FAST_RATIONAL_BIT_BUDGET);
  if (fastRational !== void 0) return fastRational;
  const principalExact = Decimal.from(false, principalMinor, -digits);
  const initialPrec = Math.max(FIN_WORK_PRECISION + 20, principalDigits + Math.max(0, -rateDec.e) + 40);
  return evaluateWithAdaptivePrecision(
    initialPrec,
    digits,
    mode,
    (workPrec) => {
      const ratePerPeriod = rateDec.div(compoundsPerYear, workPrec);
      const growth = FIN_ONE.add(ratePerPeriod).pow(totalPeriods, workPrec);
      const totalExact = principalExact.mul(growth);
      if (!growth.isFinite() || !totalExact.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "compoundInterest result exceeds supported decimal precision range");
      }
      return totalExact;
    },
    () => evalRational(MAX_RATIONAL_BIT_BUDGET),
    "compoundInterest result sits too close to a rounding boundary to guarantee exact rounding within precision limits"
  );
}
function compoundInterest(principal, annualRate, years, options) {
  const digits = scale2(options);
  const mode = options.roundingMode ?? "half-even";
  const compoundsPerYear = options.compoundsPerYear ?? 1;
  if (typeof compoundsPerYear !== "number" || !Number.isFinite(compoundsPerYear)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.compoundsPerYear must be a finite integer, received ${describeValue(compoundsPerYear)}`);
  }
  if (!Number.isInteger(compoundsPerYear)) {
    throw codedTypeError("ERR_NOT_INTEGER", `options.compoundsPerYear must be an integer, received ${describeValue(compoundsPerYear)}`);
  }
  if (compoundsPerYear < 1 || compoundsPerYear > 366) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.compoundsPerYear must be between 1 and 366, received ${describeValue(compoundsPerYear)}`);
  }
  const principalMinor = toMinorUnits(principal, options);
  if (principalMinor < 0n) {
    throw outOfRange(`principal must be non-negative, received ${describeValue(principal)}`);
  }
  const rateDec = toDecimal(annualRate, "annualRate");
  if (rateDec.isNeg() && !rateDec.isZero()) {
    throw outOfRange(`annualRate must be non-negative, received ${describeValue(annualRate)}`);
  }
  const yearsDec = toDecimal(years, "years");
  if (yearsDec.isNeg() && !yearsDec.isZero()) {
    throw outOfRange(`years must be non-negative, received ${describeValue(years)}`);
  }
  const periodsDec = yearsDec.mul(compoundsPerYear);
  if (!periodsDec.isInteger()) {
    throw codedTypeError("ERR_NOT_INTEGER", `years * compoundsPerYear must be an exact integer period count, received ${periodsDec.toFixed()}`);
  }
  const totalPeriodsBig = periodsDec.toBigInt();
  if (totalPeriodsBig > 10000n) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `total compounding periods must not exceed 10000, received ${totalPeriodsBig.toString()}`);
  }
  const totalPeriods = Number(totalPeriodsBig);
  const principalText = render(principalMinor, digits);
  if (totalPeriods === 0 || rateDec.isZero() || principalMinor === 0n) {
    return { principal: principalText, interest: render(0n, digits), total: principalText };
  }
  const totalMinor = guardBigInt(
    () => computeCompoundTotalMinor(principalMinor, rateDec, yearsDec, compoundsPerYear, totalPeriods, digits, mode)
  );
  const interestMinor = totalMinor - principalMinor;
  return {
    principal: principalText,
    interest: render(interestMinor, digits),
    total: render(totalMinor, digits)
  };
}

// src/modules/money/amortization.ts
function roundTinyPositiveShift(principalMinor, monthsBig, mode) {
  const q = principalMinor / monthsBig;
  const rem = principalMinor % monthsBig;
  if (rem * 2n < monthsBig) {
    return mode === "up" || mode === "ceil" ? q + 1n : q;
  }
  return mode === "down" || mode === "floor" ? q : q + 1n;
}
function roundPeriodInterest(balanceMinor, rateDec, reducedMonthlyRate, mode) {
  if (rateDec.isZero() || balanceMinor === 0n) return 0n;
  if (reducedMonthlyRate !== void 0) {
    return rounded(balanceMinor * reducedMonthlyRate[0], reducedMonthlyRate[1], mode);
  }
  if (isStrictlySubTenthInterest(balanceMinor, rateDec)) {
    return roundPositiveSubTenth(mode);
  }
  const [rawRateNum, rateDen] = decimalToRatio(rateDec);
  const rawMonthlyDen = rateDen * 12n;
  const g = gcdBigInt(rawRateNum, rawMonthlyDen);
  return rounded(balanceMinor * (rawRateNum / g), rawMonthlyDen / g, mode);
}
function computeMultiPeriodPaymentMinor(principalMinor, rateDec, months, digits, mode, reducedMonthlyRate) {
  const principalDigits = bigIntUpperDigitCount(principalMinor);
  if (principalDigits + rateDec.e <= -6) {
    return checkBigInt(roundTinyPositiveShift(principalMinor, BigInt(months), mode), "Money result");
  }
  if (rateDec.e > 0 && rateDec.e * months > MAX_EXPONENT2) {
    throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
  }
  const evalRational = (budget) => {
    if (reducedMonthlyRate === void 0) return void 0;
    const [a, b] = reducedMonthlyRate;
    const ab = a + b;
    if (bigIntBitLength(ab) * months > budget) return void 0;
    const nBig = BigInt(months);
    const abN = ab ** nBig;
    const bN = b ** nBig;
    return rounded(principalMinor * a * abN, b * (abN - bN), mode);
  };
  const fastRational = evalRational(FAST_RATIONAL_BIT_BUDGET);
  if (fastRational !== void 0) return fastRational;
  const principalExact = Decimal.from(false, principalMinor, -digits);
  const initialPrec = Math.max(FIN_WORK_PRECISION + 20, principalDigits + Math.max(0, -rateDec.e) + 40);
  return evaluateWithAdaptivePrecision(
    initialPrec,
    digits,
    mode,
    (workPrec) => {
      const monthlyRate = rateDec.div(12, workPrec);
      const powN = FIN_ONE.add(monthlyRate).pow(months, workPrec);
      const denom = powN.sub(FIN_ONE);
      if (!powN.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
      }
      if (denom.isZero()) return void 0;
      const pmtExact = principalExact.mul(monthlyRate).mul(powN).div(denom, workPrec);
      if (!pmtExact.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
      }
      return pmtExact;
    },
    () => evalRational(MAX_RATIONAL_BIT_BUDGET),
    "amortizeLoan monthly payment sits too close to a rounding boundary to guarantee exact rounding within precision limits"
  );
}
function amortizeLoan(principal, annualRate, months, options) {
  const digits = scale2(options);
  const mode = options.roundingMode ?? "half-even";
  if (typeof months !== "number" || !Number.isFinite(months)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `months must be a finite integer, received ${describeValue(months)}`);
  }
  if (!Number.isInteger(months)) {
    throw codedTypeError("ERR_NOT_INTEGER", `months must be an integer, received ${describeValue(months)}`);
  }
  if (months < 1 || months > 1200) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `months must be between 1 and 1200, received ${describeValue(months)}`);
  }
  const principalMinor = toMinorUnits(principal, options);
  if (principalMinor < 0n) {
    throw outOfRange(`principal must be non-negative, received ${describeValue(principal)}`);
  }
  const rateDec = toDecimal(annualRate, "annualRate");
  if (rateDec.isNeg() && !rateDec.isZero()) {
    throw outOfRange(`annualRate must be non-negative, received ${describeValue(annualRate)}`);
  }
  const zeroText = render(0n, digits);
  if (principalMinor === 0n) {
    const schedule3 = Array.from({ length: months }, (_, i) => ({
      period: i + 1,
      payment: zeroText,
      principal: zeroText,
      interest: zeroText,
      balance: zeroText
    }));
    return { principal: zeroText, monthlyPayment: zeroText, totalPayment: zeroText, totalInterest: zeroText, schedule: schedule3 };
  }
  const reducedMonthlyRate = rateDec.isZero() ? void 0 : guardBigInt(() => tryReducePeriodRate(rateDec, 12n));
  if (months === 1) {
    const interestMinor = guardBigInt(
      () => roundPeriodInterest(principalMinor, rateDec, reducedMonthlyRate, mode)
    );
    const paymentMinor = checkBigInt(principalMinor + interestMinor, "Money result");
    const principalText = render(principalMinor, digits);
    const interestText = interestMinor === 0n ? zeroText : render(interestMinor, digits);
    const paymentText = paymentMinor === 0n ? zeroText : render(paymentMinor, digits);
    return {
      principal: principalText,
      monthlyPayment: paymentText,
      totalPayment: paymentText,
      totalInterest: interestText,
      schedule: [
        {
          period: 1,
          payment: paymentText,
          principal: principalText,
          interest: interestText,
          balance: zeroText
        }
      ]
    };
  }
  const monthlyPaymentMinor = rateDec.isZero() ? rounded(principalMinor, BigInt(months), mode) : guardBigInt(
    () => computeMultiPeriodPaymentMinor(principalMinor, rateDec, months, digits, mode, reducedMonthlyRate)
  );
  const schedule2 = new Array(months);
  let balance = principalMinor;
  let totalPaymentMinor = 0n;
  let totalInterestMinor = 0n;
  for (let period = 1; period <= months; period++) {
    const interestMinor = rateDec.isZero() ? 0n : guardBigInt(() => roundPeriodInterest(balance, rateDec, reducedMonthlyRate, mode));
    let principalPaid;
    let paymentMinor;
    if (period === months || balance === 0n) {
      principalPaid = balance;
      paymentMinor = principalPaid + interestMinor;
      balance = 0n;
    } else {
      const candidatePrincipal = monthlyPaymentMinor - interestMinor;
      if (candidatePrincipal >= balance) {
        principalPaid = balance;
        paymentMinor = principalPaid + interestMinor;
        balance = 0n;
      } else {
        principalPaid = candidatePrincipal > 0n ? candidatePrincipal : 0n;
        paymentMinor = principalPaid + interestMinor;
        balance -= principalPaid;
      }
    }
    totalPaymentMinor += paymentMinor;
    totalInterestMinor += interestMinor;
    schedule2[period - 1] = {
      period,
      payment: paymentMinor === 0n ? zeroText : render(paymentMinor, digits),
      principal: principalPaid === 0n ? zeroText : render(principalPaid, digits),
      interest: interestMinor === 0n ? zeroText : render(interestMinor, digits),
      balance: balance === 0n ? zeroText : render(balance, digits)
    };
  }
  return {
    principal: render(principalMinor, digits),
    monthlyPayment: render(monthlyPaymentMinor, digits),
    totalPayment: render(totalPaymentMinor, digits),
    totalInterest: render(totalInterestMinor, digits),
    schedule: schedule2
  };
}

// src/modules/money/valuation-internal.ts
var MAX_SIDE_DIGITS = 1e3;
function toBoundedDecimal(value, name) {
  const decimal = toDecimal(value, name).trimmed();
  if (!decimal.isZero() && (decimal.e >= MAX_SIDE_DIGITS || decimal.x < -MAX_SIDE_DIGITS)) {
    throw outOfRange(`${name} must have at most ${MAX_SIDE_DIGITS} digits on each side of the decimal point`);
  }
  return decimal;
}
function scaleCashFlows(cashFlows, min, max) {
  if (!Array.isArray(cashFlows)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `cashFlows must be an array, received ${describeValue(cashFlows)}`);
  }
  if (cashFlows.length < min || cashFlows.length > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `cashFlows must contain between ${min} and ${max} entries, received ${cashFlows.length}`);
  }
  const values = [];
  let places = 0;
  for (let i = 0; i < cashFlows.length; i++) {
    if (!(i in cashFlows)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "cashFlows must not contain sparse slots");
    const value = toBoundedDecimal(cashFlows[i], `cashFlows[${i}]`);
    values.push(value);
    if (!value.isZero()) places = Math.max(places, -value.x);
  }
  const flows = values.map((value) => {
    if (value.isZero()) return 0n;
    const magnitude = value.c * 10n ** BigInt(value.x + places);
    return value.neg ? -magnitude : magnitude;
  });
  return { flows, places };
}

// src/modules/money/valuation.ts
var MAX_CASH_FLOWS = 1e4;
var GUARD_BITS = [192, 1024, 4096];
var MAX_GROWTH_BITS = 16384;
var precisionLoss = () => new NumericRangeError("ERR_PRECISION_LOSS", "netPresentValue cannot guarantee correct rounding within its precision budget");
var exactNumerator = (flows, num, den) => {
  let total = flows[flows.length - 1];
  let power2 = 1n;
  for (let t = flows.length - 2; t >= 0; t--) {
    power2 *= num;
    total = total * den + flows[t] * power2;
  }
  return total;
};
var boundSum = (flows, num, den, bits) => {
  const width = BigInt(bits);
  const discountLow = (den << width) / num;
  const discountHigh = discountLow + 1n;
  let low = 0n;
  let high = 0n;
  for (let t = flows.length - 1; t >= 0; t--) {
    const flow = flows[t] << width;
    low = (low * (low >= 0n ? discountLow : discountHigh) >> width) + flow;
    high = -(-high * (high >= 0n ? discountHigh : discountLow) >> width) + flow;
  }
  return [low, high];
};
var growthBits = (periods, num, den) => {
  if (den <= num) return 0;
  const ratio2 = Number((den << 64n) / num) / 2 ** 64;
  return Math.ceil(periods * (Number.isFinite(ratio2) ? Math.log2(ratio2) : bigIntBitLength(den) - bigIntBitLength(num)));
};
var evaluate = (flows, places, num, den, digits, mode) => {
  const last2 = flows.length - 1;
  const minor = 10n ** BigInt(digits);
  const flowUnit = 10n ** BigInt(places);
  if (last2 * bigIntBitLength(num > den ? num : den) <= MAX_RATIONAL_BIT_BUDGET) {
    return rounded(exactNumerator(flows, num, den) * minor, num ** BigInt(last2) * flowUnit, mode);
  }
  const growth = growthBits(last2, num, den);
  if (growth > MAX_GROWTH_BITS) throw precisionLoss();
  for (const guard of GUARD_BITS) {
    const bits = growth + guard;
    const [low, high] = boundSum(flows, num, den, bits);
    const unit2 = flowUnit << BigInt(bits);
    const result = rounded(low * minor, unit2, mode);
    if (result === rounded(high * minor, unit2, mode)) return result;
  }
  throw precisionLoss();
};
function netPresentValue(rate, cashFlows, options) {
  const digits = scale2(options);
  const { initialAtZero = true } = options;
  assertBoolean(initialAtZero, "options.initialAtZero");
  const [rateNum, rateDen] = decimalToRatio(toBoundedDecimal(rate, "rate"));
  if (rateNum + rateDen <= 0n) throw outOfRange(`rate must be greater than -1, received ${describeValue(rate)}`);
  const { flows, places } = scaleCashFlows(cashFlows, 1, MAX_CASH_FLOWS);
  if (!initialAtZero) flows.unshift(0n);
  const divisor = gcdBigInt(rateNum + rateDen, rateDen);
  return render(
    evaluate(flows, places, (rateNum + rateDen) / divisor, rateDen / divisor, digits, options.roundingMode ?? "half-even"),
    digits
  );
}

// src/modules/money/irr.ts
var MAX_CASH_FLOWS2 = 1200;
var precisionLoss2 = () => new NumericRangeError("ERR_PRECISION_LOSS", "internalRateOfReturn did not reach a proven result within its iteration or precision budget");
var option = (value, name, fallback, min, max) => {
  if (value === void 0) return fallback;
  assertInteger(value, name);
  if (value < min || value > max) {
    throw outOfRange(`${name} must be between ${min} and ${max}, received ${describeValue(value)}`);
  }
  return value;
};
var conventionalFlows = (flows) => {
  let first2 = 0;
  let last2 = flows.length - 1;
  while (first2 <= last2 && flows[first2] === 0n) first2++;
  while (last2 >= first2 && flows[last2] === 0n) last2--;
  let changes = 0;
  let negative;
  for (let i = first2; i <= last2; i++) {
    const flow = flows[i];
    if (flow === 0n) continue;
    if (negative !== void 0 && negative !== flow < 0n) changes++;
    negative = flow < 0n;
  }
  if (changes === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "cashFlows must contain at least one positive and one negative entry");
  }
  if (changes > 1) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "cashFlows must change sign exactly once; other sequences can have several rates of return");
  }
  return flows.slice(first2, last2 + 1);
};
var locateRoot = (flows, grid, maxIterations) => {
  const above = flows[0] > 0n;
  const terms = [];
  let power2 = 1n;
  for (const flow of flows) {
    terms.push(flow * power2);
    power2 *= grid;
  }
  let remaining = maxIterations;
  const probe = (point2) => {
    if (remaining-- <= 0 || bigIntBitLength(point2) * (flows.length - 1) > MAX_RATIONAL_BIT_BUDGET) throw precisionLoss2();
    let value = 0n;
    let slope = 0n;
    for (const term of terms) {
      slope = slope * point2 + value;
      value = value * point2 + term;
    }
    if (value === 0n) return { side: 0, next: point2 };
    return value > 0n === above ? { side: 1, next: point2 - value / slope } : { side: -1, next: point2 };
  };
  let low = 0n;
  let high;
  let newton = 0n;
  let point = grid;
  let expansion = 1n;
  let bisect = false;
  for (; ; ) {
    const width = high === void 0 ? void 0 : high - low;
    const { side, next } = probe(point);
    if (side === 0) return { floor: point, exact: true };
    if (side < 0) {
      low = point;
    } else {
      high = point;
      newton = next;
    }
    if (high === void 0) {
      point <<= expansion;
      expansion *= 2n;
      continue;
    }
    if (high - low === 1n) return { floor: low, exact: false };
    bisect = !bisect && width !== void 0 && (high - low) * 2n > width;
    if (bisect) point = low + high >> 1n;
    else point = newton === high ? high - 1n : newton;
  }
};
function internalRateOfReturn(cashFlows, options = {}) {
  assertObject(options, "options");
  const decimals = option(options.decimals, "options.decimals", 6, 0, 18);
  const maxIterations = option(options.maxIterations, "options.maxIterations", 100, 1, 1e3);
  assertRoundingMode(options.roundingMode);
  const mode = options.roundingMode ?? "half-even";
  const flows = conventionalFlows(scaleCashFlows(cashFlows, 2, MAX_CASH_FLOWS2).flows);
  const grid = 2n * 10n ** BigInt(decimals);
  const { floor, exact } = locateRoot(flows, grid, maxIterations);
  const halfSteps = floor - grid;
  return render(exact ? rounded(halfSteps, 2n, mode) : rounded(halfSteps * 2n + 1n, 4n, mode), decimals);
}

// src/modules/money/units.ts
var MAX_TOKEN_DECIMALS = 78;
var MAX_TOKEN_DIGITS = 1024;
var INTEGER_RE = /^[+-]?\d+$/;
var factors = [];
var pow102 = (exponent) => exponent <= MAX_TOKEN_DECIMALS ? factors[exponent] ?? (factors[exponent] = 10n ** BigInt(exponent)) : 10n ** BigInt(exponent);
var digitLimit;
var integerInRange = (value, name, max) => {
  assertInteger(value, name);
  if (value < 0 || value > max) {
    throw outOfRange(`${name} must be between 0 and ${max}, received ${describeValue(value)}`);
  }
  return value;
};
var tooLong = (name) => outOfRange(`${name} must have at most ${MAX_TOKEN_DIGITS} digits`);
var assertTokenSize = (value, name) => {
  const limit = digitLimit ?? (digitLimit = pow102(MAX_TOKEN_DIGITS));
  if ((value < 0n ? -value : value) >= limit) throw tooLong(name);
  return value;
};
var resolveMode = (options) => {
  assertObject(options, "options");
  assertRoundingMode(options.roundingMode);
  return options.roundingMode;
};
var divide2 = (numerator, denominator, mode) => {
  if (mode === void 0 && numerator % denominator !== 0n) {
    throw new NumericRangeError("ERR_PRECISION_LOSS", "Value has non-zero digits below the smallest unit; provide roundingMode");
  }
  return rounded(numerator, denominator, mode);
};
var toUnits = (units) => {
  if (typeof units === "bigint") return assertTokenSize(units, "units");
  if (typeof units !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `units must be a bigint or integer string, received ${describeValue(units)}`);
  }
  if (units.length > MAX_TOKEN_DIGITS + Number(units[0] === "+" || units[0] === "-")) throw tooLong("units");
  if (!INTEGER_RE.test(units)) {
    throw new NumericTypeError("ERR_INVALID_NUMBER", `units must be a bigint or integer string, received ${describeValue(units)}`);
  }
  return BigInt(units);
};
function parseTokenUnits(amount, decimals, options = {}) {
  const scale3 = integerInRange(decimals, "decimals", MAX_TOKEN_DECIMALS);
  const mode = resolveMode(options);
  if (typeof amount === "string" && amount.length > MAX_TOKEN_DIGITS) {
    if (amount.length > MAX_TOKEN_DIGITS + 16) throw tooLong("amount");
    const coefficient = amount.split(/[eE]/, 1)[0];
    const sign4 = Number(coefficient[0] === "+" || coefficient[0] === "-");
    if (coefficient.length - sign4 - Number(coefficient.includes(".")) > MAX_TOKEN_DIGITS) throw tooLong("amount");
  }
  if (typeof amount === "bigint") assertTokenSize(amount, "amount");
  if (typeof amount === "number" && Number.isInteger(amount) && !Number.isSafeInteger(amount)) {
    throw new NumericRangeError("ERR_PRECISION_LOSS", "amount must be a safe integer when given as a number; pass a string or bigint");
  }
  const value = toDecimal(amount, "amount").trimmed();
  if (value.isZero()) return 0n;
  if (value.e + scale3 >= MAX_TOKEN_DIGITS) throw tooLong("amount");
  const sign3 = value.neg ? -1n : 1n;
  const shift = value.x + scale3;
  if (shift >= 0) return sign3 * value.c * pow102(shift);
  if (value.e + scale3 < -1) return divide2(sign3, 10n, mode);
  return divide2(sign3 * value.c, pow102(-shift), mode);
}
function formatTokenUnits(units, decimals, options = {}) {
  const scale3 = integerInRange(decimals, "decimals", MAX_TOKEN_DECIMALS);
  const mode = resolveMode(options);
  const { trimTrailingZeros = true } = options;
  assertBoolean(trimTrailingZeros, "options.trimTrailingZeros");
  const max = options.maxFractionDigits === void 0 ? scale3 : integerInRange(options.maxFractionDigits, "options.maxFractionDigits", scale3);
  const min = options.minFractionDigits === void 0 ? 0 : integerInRange(options.minFractionDigits, "options.minFractionDigits", scale3);
  if (min > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "options.minFractionDigits must not exceed options.maxFractionDigits");
  }
  const value = divide2(toUnits(units), pow102(scale3 - max), mode);
  const digits = (value < 0n ? -value : value).toString().padStart(max + 1, "0");
  const point = digits.length - max;
  let end = digits.length;
  if (trimTrailingZeros) while (end > point + min && digits.charCodeAt(end - 1) === 48) end--;
  return (value < 0n ? "-" : "") + digits.slice(0, point) + (end > point ? `.${digits.slice(point, end)}` : "");
}
function convertTokenUnits(units, fromDecimals, toDecimals, options = {}) {
  const from = integerInRange(fromDecimals, "fromDecimals", MAX_TOKEN_DECIMALS);
  const to = integerInRange(toDecimals, "toDecimals", MAX_TOKEN_DECIMALS);
  const mode = resolveMode(options);
  const value = toUnits(units);
  return to >= from ? assertTokenSize(value * pow102(to - from), "units") : divide2(value, pow102(from - to), mode);
}

// src/modules/money/helper.ts
function createMoneyHelper(defaults) {
  if (!defaults || typeof defaults !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `defaults must be an object, received ${describeValue(defaults)}`);
  }
  const digits = scale2(defaults);
  const currency = defaults.currency.toUpperCase();
  const base = { currency };
  if (defaults.fractionDigits !== void 0) base.fractionDigits = defaults.fractionDigits;
  if (defaults.roundingMode !== void 0) base.roundingMode = defaults.roundingMode;
  const mergeOpts = (overrides) => {
    if (!overrides) return base;
    const merged = {
      currency: overrides.currency ?? base.currency
    };
    const frac = overrides.fractionDigits ?? base.fractionDigits;
    if (frac !== void 0) merged.fractionDigits = frac;
    const rounding = overrides.roundingMode ?? base.roundingMode;
    if (rounding !== void 0) merged.roundingMode = rounding;
    return merged;
  };
  return Object.freeze({
    currency,
    fractionDigits: digits,
    toMinorUnits: (amount, overrides) => toMinorUnits(amount, mergeOpts(overrides)),
    fromMinorUnits: (amount, overrides) => fromMinorUnits(amount, mergeOpts(overrides)),
    add: (a, b, overrides) => addMoney(a, b, mergeOpts(overrides)),
    subtract: (a, b, overrides) => subtractMoney(a, b, mergeOpts(overrides)),
    sum: (amounts, overrides) => sumMoney(amounts, mergeOpts(overrides)),
    compare: (a, b, overrides) => compareMoney(a, b, mergeOpts(overrides)),
    multiply: (amount, factor, overrides) => multiplyMoney(amount, factor, mergeOpts(overrides)),
    allocate: (amount, ratios, overrides) => allocateMoney(amount, ratios, mergeOpts(overrides)),
    split: (amount, parts, overrides) => splitMoney(amount, parts, mergeOpts(overrides)),
    prorate: (amount, used, total, overrides) => prorateMoney(amount, used, total, mergeOpts(overrides)),
    percentageOf: (amount, percent, overrides) => percentageOfMoney(amount, percent, mergeOpts(overrides)),
    calculateTax: (amount, rate, mode, overrides) => calculateTax(amount, rate, { ...mergeOpts(overrides), mode }),
    applyDiscount: (amount, discount, overrides) => applyDiscount(amount, discount, mergeOpts(overrides)),
    abs: (amount, overrides) => absMoney(amount, mergeOpts(overrides)),
    negate: (amount, overrides) => negateMoney(amount, mergeOpts(overrides)),
    min: (amounts, overrides) => minMoney(amounts, mergeOpts(overrides)),
    max: (amounts, overrides) => maxMoney(amounts, mergeOpts(overrides)),
    isZero: (amount, overrides) => isZeroMoney(amount, mergeOpts(overrides)),
    isPositive: (amount, overrides) => isPositiveMoney(amount, mergeOpts(overrides)),
    isNegative: (amount, overrides) => isNegativeMoney(amount, mergeOpts(overrides)),
    convert: (amount, rate, to, overrides) => {
      const opts = { from: currency, to };
      if (defaults.fractionDigits !== void 0) opts.fromFractionDigits = defaults.fractionDigits;
      if (overrides?.toFractionDigits !== void 0) opts.toFractionDigits = overrides.toFractionDigits;
      const rounding = overrides?.roundingMode ?? defaults.roundingMode;
      if (rounding !== void 0) opts.roundingMode = rounding;
      return convertMoney(amount, rate, opts);
    },
    round: (amount, roundingMode) => {
      const mode = roundingMode ?? defaults.roundingMode;
      return roundMoney(amount, { ...base, roundingMode: mode });
    },
    format: (amount, overrides) => formatMoney(amount, overrides ? { ...defaults, ...overrides } : defaults),
    compoundInterest: (principal, annualRate, years, overrides) => {
      const opts = { ...mergeOpts(overrides) };
      if (overrides?.compoundsPerYear !== void 0) opts.compoundsPerYear = overrides.compoundsPerYear;
      return compoundInterest(principal, annualRate, years, opts);
    },
    amortizeLoan: (principal, annualRate, months, overrides) => amortizeLoan(principal, annualRate, months, mergeOpts(overrides)),
    netPresentValue: (rate, cashFlows, overrides) => {
      const opts = { ...mergeOpts(overrides) };
      if (overrides?.initialAtZero !== void 0) opts.initialAtZero = overrides.initialAtZero;
      return netPresentValue(rate, cashFlows, opts);
    }
  });
}

// src/modules/locale/index.ts
var LOCALE_PROFILE_LIMIT = 64;
var localeProfiles = /* @__PURE__ */ new Map();
function getLocaleProfile(locale, format) {
  const key = JSON.stringify([locale, format]);
  const cached2 = localeProfiles.get(key);
  if (cached2) {
    localeProfiles.delete(key);
    localeProfiles.set(key, cached2);
    return cached2;
  }
  const formatter = new Intl.NumberFormat(locale, { ...format, maximumFractionDigits: 20 });
  const decimalSeparator = formatter.formatToParts(1.1234567).find((p) => p.type === "decimal")?.value;
  const groupParts = formatter.formatToParts(123456789012345n);
  const groupSeparator = groupParts.find((p) => p.type === "group")?.value;
  const digits = /* @__PURE__ */ new Map();
  const digitFormatter = new Intl.NumberFormat(locale, { useGrouping: false });
  for (let i = 0; i < 10; i++) digits.set(digitFormatter.format(i), String(i));
  const lengths = groupParts.filter((p) => p.type === "integer").map((p) => [...p.value].length);
  const primary = lengths[lengths.length - 1] ?? 3;
  const secondary = lengths[lengths.length - 2] ?? primary;
  const numericTypes = /* @__PURE__ */ new Set(["integer", "group", "decimal", "fraction"]);
  const affixes = [12345.6, -12345.6].map((sample2) => {
    const parts = formatter.formatToParts(sample2);
    const start = parts.findIndex((p) => numericTypes.has(p.type));
    let end = parts.length - 1;
    while (end > 0) {
      const part = parts[end];
      if (part === void 0 || numericTypes.has(part.type)) break;
      end--;
    }
    return {
      prefix: parts.slice(0, start).map((p) => p.value).join(""),
      suffix: parts.slice(end + 1).map((p) => p.value).join(""),
      negative: sample2 < 0
    };
  });
  const profile = {
    formatter,
    decimalSeparator,
    groupSeparator,
    digits,
    primary,
    secondary,
    affixes,
    groupingByExponent: /* @__PURE__ */ new Map()
  };
  localeProfiles.set(key, profile);
  if (localeProfiles.size > LOCALE_PROFILE_LIMIT) localeProfiles.delete(localeProfiles.keys().next().value);
  return profile;
}
function parse(value, options, style, currencyOptions) {
  if (typeof value !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `value must be a string, received ${describeValue(value)}`);
  assertObject(options, "options");
  const locale = options.locale;
  if (typeof locale !== "string" || !locale) throw codedTypeError("ERR_INVALID_ARG_TYPE", `locale must be a nonempty string, received ${describeValue(locale)}`);
  if (value.length > MAX_EXPONENT2 * 2 + 100) throw outOfRange("Localized input is too long");
  let currency;
  let currencyDisplay;
  let currencySign;
  if (style === "currency") {
    const requestedCurrency = currencyOptions?.currency;
    if (!currencyOptions || typeof requestedCurrency !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `currency must be a string, received ${describeValue(requestedCurrency)}`);
    const allowCustom = currencyOptions.allowCustomCurrency;
    if (allowCustom !== void 0 && typeof allowCustom !== "boolean") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.allowCustomCurrency must be a boolean, received ${describeValue(allowCustom)}`);
    }
    const code = requestedCurrency.toUpperCase();
    if (!isSupportedCurrency(code)) {
      if (!allowCustom) throw outOfRange(`Unsupported currency: ${describeValue(requestedCurrency)}`);
      if (!/^[A-Z]{3}$/.test(code)) {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `currency must be a three-letter code, received ${describeValue(requestedCurrency)}`);
      }
    }
    currency = code;
    currencyDisplay = currencyOptions.currencyDisplay;
    if (currencyDisplay !== void 0 && !["symbol", "code", "narrowSymbol"].includes(currencyDisplay)) {
      throw outOfRange(`options.currencyDisplay must be "symbol", "code", or "narrowSymbol", received ${describeValue(currencyDisplay)}`);
    }
    currencySign = currencyOptions.currencySign;
    if (currencySign !== void 0 && !["standard", "accounting"].includes(currencySign)) {
      throw outOfRange(`options.currencySign must be "standard" or "accounting", received ${describeValue(currencySign)}`);
    }
  }
  const { formatter, decimalSeparator, groupSeparator, digits, primary, secondary, affixes, groupingByExponent } = getLocaleProfile(locale, { style, currency, currencyDisplay, currencySign });
  let body;
  let negative = false;
  for (const affix of affixes) {
    const { prefix, suffix } = affix;
    if (value.startsWith(prefix) && value.endsWith(suffix)) {
      const candidate = value.slice(prefix.length, suffix ? -suffix.length : void 0);
      if ([...candidate].some((c) => digits.has(c))) {
        const forbidden = [...candidate].some((c) => !digits.has(c) && c !== decimalSeparator && c !== groupSeparator);
        if (!forbidden) {
          body = candidate;
          negative = affix.negative;
          break;
        }
      }
    }
  }
  if (body === void 0) throw outOfRange("Localized affix or digits do not match locale");
  const fractions = decimalSeparator ? body.split(decimalSeparator) : [body];
  if (fractions.length > 2 || !fractions[0] || fractions.length === 2 && !fractions[1]) throw outOfRange("Malformed localized decimal");
  const groups = groupSeparator ? fractions[0].split(groupSeparator) : [fractions[0]];
  const decode = (text) => {
    let result = "";
    for (const char of text) {
      const digit = digits.get(char);
      if (digit === void 0) throw outOfRange("Invalid localized digit");
      result += digit;
    }
    return result;
  };
  const integerGroups = groups.map(decode);
  if (integerGroups.some((g) => !g)) throw outOfRange("Empty digit group");
  if (groups.length > 1) {
    const firstGroup = integerGroups[0] ?? "";
    const lastGroup = integerGroups[integerGroups.length - 1] ?? "";
    if (lastGroup.length !== primary || firstGroup.length > secondary || integerGroups.slice(1, -1).some((g) => g.length !== secondary)) throw outOfRange("Malformed grouping");
    const totalDigits = integerGroups.reduce((n, g) => n + g.length, 0);
    const sampleExponent = totalDigits - (style === "percent" ? 3 : 1);
    if (totalDigits <= 15 && sampleExponent >= 0) {
      let usesGrouping = groupingByExponent.get(sampleExponent);
      if (usesGrouping === void 0) {
        usesGrouping = formatter.formatToParts(10n ** BigInt(sampleExponent)).some((p) => p.type === "group");
        groupingByExponent.set(sampleExponent, usesGrouping);
      }
      if (!usesGrouping) throw outOfRange("Grouping not used at this magnitude");
    }
  }
  const fracText = fractions[1];
  const fraction = fractions.length === 2 && fracText !== void 0 ? decode(fracText) : "";
  const canonical = (negative ? "-" : "") + integerGroups.join("") + (fraction ? "." + fraction : "");
  const parsed = toDecimal(canonical, "value");
  if (style !== "percent" || parsed.isZero()) return decimalToString(parsed);
  return decimalToString(toDecimal(`${decimalToString(parsed)}e-2`, "percent"));
}
function parseLocalizedNumber(value, options) {
  return parse(value, options, "decimal");
}
function parseLocalizedCurrency(value, options) {
  return parse(value, options, "currency", options);
}
function parseLocalizedPercent(value, options) {
  return parse(value, options, "percent");
}

// src/modules/normalization/index.ts
var NESTED_NORMALIZER = /* @__PURE__ */ Symbol("precisekit.nestedNormalizer");
var error = (path, code) => ({ path, code, message: `Normalization failed: ${code}` });
var unsafe = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var plain = (v) => typeof v === "object" && v !== null && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
var arrayLength = (value) => {
  if (!Array.isArray(value)) throw new TypeError();
  const descriptor = Object.getOwnPropertyDescriptor(value, "length");
  if (!descriptor || !("value" in descriptor) || !Number.isSafeInteger(descriptor.value) || descriptor.value < 0) throw new TypeError();
  return descriptor.value;
};
function applyCompiledField(input, f, data, errors) {
  const ownInput = Object.getOwnPropertyDescriptor(input, f.key);
  const source = ownInput ?? f.fallback;
  if (!source) {
    if (!f.isOptional) errors.push(error([f.key], "MISSING_FIELD"));
    return;
  }
  if (!("value" in source)) {
    errors.push(error([f.key], "ACCESSOR"));
    return;
  }
  if (source.value === void 0 && f.isOptional) {
    Object.defineProperty(data, f.key, { value: void 0, enumerable: true, writable: true, configurable: true });
    return;
  }
  if (source.value === null && f.isNullable) {
    Object.defineProperty(data, f.key, { value: null, enumerable: true, writable: true, configurable: true });
    return;
  }
  try {
    if (f.isNested) {
      const nested = Reflect.apply(f.fn, void 0, [source.value]);
      if (nested && nested.success) {
        Object.defineProperty(data, f.key, { value: nested.data, enumerable: true, writable: true, configurable: true });
      } else if (nested && Array.isArray(nested.errors) && nested.errors.length > 0) {
        for (const nestedError of nested.errors) {
          errors.push(error([f.key, ...nestedError.path], nestedError.code));
        }
      } else {
        errors.push(error([f.key], "INVALID_FIELD"));
      }
    } else {
      const value = Reflect.apply(f.fn, void 0, [source.value]);
      if (value === null || value === void 0) errors.push(error([f.key], "INVALID_FIELD"));
      else Object.defineProperty(data, f.key, { value, enumerable: true, writable: true, configurable: true });
    }
  } catch {
    errors.push(error([f.key], "INVALID_FIELD"));
  }
}
function normalizeRecord(input, schema, options = {}) {
  const errors = [];
  const data = {};
  try {
    if (!plain(input) || !plain(schema)) return { success: false, errors: [error([], "INVALID_RECORD")] };
    if (options.unknownKeys !== void 0 && options.unknownKeys !== "strip" && options.unknownKeys !== "reject") throw new TypeError();
    const fields = Object.getOwnPropertyDescriptors(schema);
    for (const key of Reflect.ownKeys(fields)) {
      if (typeof key !== "string" || unsafe.has(key)) {
        errors.push(error([], "UNSAFE_SCHEMA_KEY"));
        continue;
      }
      const descriptor = fields[key];
      if (!descriptor || !("value" in descriptor)) {
        errors.push(error([key], "ACCESSOR"));
        continue;
      }
      const field = descriptor.value;
      let fn = field;
      let fallback;
      let isOptional = false;
      let isNullable = false;
      if (typeof field !== "function") {
        if (!plain(field)) {
          errors.push(error([key], "INVALID_SCHEMA"));
          continue;
        }
        const fd = Object.getOwnPropertyDescriptor(field, "normalize");
        fn = fd && "value" in fd ? fd.value : void 0;
        fallback = Object.getOwnPropertyDescriptor(field, "default");
        const optDesc = Object.getOwnPropertyDescriptor(field, "optional");
        if (optDesc) {
          if (!("value" in optDesc)) {
            errors.push(error([key], "ACCESSOR"));
            continue;
          }
          if (optDesc.value !== void 0 && typeof optDesc.value !== "boolean") {
            errors.push(error([key], "INVALID_SCHEMA"));
            continue;
          }
          isOptional = optDesc.value === true;
        }
        const nullDesc = Object.getOwnPropertyDescriptor(field, "nullable");
        if (nullDesc) {
          if (!("value" in nullDesc)) {
            errors.push(error([key], "ACCESSOR"));
            continue;
          }
          if (nullDesc.value !== void 0 && typeof nullDesc.value !== "boolean") {
            errors.push(error([key], "INVALID_SCHEMA"));
            continue;
          }
          isNullable = nullDesc.value === true;
        }
      }
      if (typeof fn !== "function") {
        errors.push(error([key], "INVALID_SCHEMA"));
        continue;
      }
      applyCompiledField(
        input,
        {
          key,
          fn,
          isNested: Object.prototype.hasOwnProperty.call(fn, NESTED_NORMALIZER),
          fallback,
          isOptional,
          isNullable
        },
        data,
        errors
      );
    }
    for (const key of Reflect.ownKeys(input)) {
      const own2 = Object.getOwnPropertyDescriptor(input, key);
      if (own2 && !("value" in own2)) errors.push(error([String(key)], "ACCESSOR"));
      else if (options.unknownKeys === "reject" && (typeof key !== "string" || !Object.prototype.hasOwnProperty.call(fields, key))) errors.push(error([String(key)], "UNKNOWN_FIELD"));
    }
  } catch {
    errors.push(error([], "INVALID_RECORD"));
  }
  return errors.length ? { success: false, errors } : { success: true, data };
}
function normalizeArray(input, normalizer, options = {}) {
  const entries = [];
  const errors = [];
  let length;
  let onError;
  try {
    onError = options.onError;
    if (onError !== void 0 && onError !== "collect" && onError !== "fail-fast") throw new TypeError();
  } catch {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `Invalid normalization error policy: onError must be "collect" or "fail-fast", received ${describeValue(onError)}`);
  }
  try {
    if (!Array.isArray(input) || typeof normalizer !== "function") throw new TypeError();
    length = arrayLength(input);
  } catch {
    return { success: false, entries, errors: [error([], "INVALID_ARRAY")] };
  }
  for (let index = 0; index < length; index++) {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(input, index);
      if (!descriptor) errors.push(error([index], "MISSING_ENTRY"));
      else if (!("value" in descriptor)) errors.push(error([index], "ACCESSOR"));
      else {
        const result = normalizer(descriptor.value);
        if (!plain(result)) throw new TypeError();
        const status = Object.getOwnPropertyDescriptor(result, "success");
        if (!status || !("value" in status)) throw new TypeError();
        if (status.value === true) {
          const data = Object.getOwnPropertyDescriptor(result, "data");
          if (!data || !("value" in data)) throw new TypeError();
          entries.push({ index, data: data.value });
        } else if (status.value === false) {
          const issues = Object.getOwnPropertyDescriptor(result, "errors");
          if (!issues || !("value" in issues)) throw new TypeError();
          const issuesLength = arrayLength(issues.value);
          if (issuesLength === 0) throw new TypeError();
          const validated = [];
          for (let i = 0; i < issuesLength; i++) {
            const item = Object.getOwnPropertyDescriptor(issues.value, i);
            if (!item || !("value" in item) || !plain(item.value)) throw new TypeError();
            const fields = Object.getOwnPropertyDescriptors(item.value);
            const pathField = fields["path"];
            const codeField = fields["code"];
            if (!pathField || !("value" in pathField) || !Array.isArray(pathField.value) || !codeField || !("value" in codeField) || typeof codeField.value !== "string") throw new TypeError();
            const pathLength = arrayLength(pathField.value);
            const path = [index];
            for (let p = 0; p < pathLength; p++) {
              const segment = Object.getOwnPropertyDescriptor(pathField.value, p);
              if (!segment || !("value" in segment) || typeof segment.value !== "string" && (typeof segment.value !== "number" || !Number.isSafeInteger(segment.value))) throw new TypeError();
              path.push(segment.value);
            }
            validated.push(error(path, codeField.value));
          }
          errors.push(...validated);
        } else throw new TypeError();
      }
    } catch {
      errors.push(error([index], "INVALID_ENTRY"));
    }
    if (errors.length && onError === "fail-fast") break;
  }
  return errors.length ? { success: false, entries, errors } : { success: true, data: entries.map((entry) => entry.data) };
}
function tryCompileRecordSchema(schema, options) {
  try {
    if (!plain(schema)) return null;
    if (options.unknownKeys !== void 0 && options.unknownKeys !== "strip" && options.unknownKeys !== "reject") return null;
    const rejectUnknown = options.unknownKeys === "reject";
    const descriptors = Object.getOwnPropertyDescriptors(schema);
    const compiled = [];
    const knownKeys = /* @__PURE__ */ new Set();
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== "string" || unsafe.has(key)) return null;
      const descriptor = descriptors[key];
      if (!descriptor || !("value" in descriptor)) return null;
      const field = descriptor.value;
      let fn = field;
      let fallback;
      let isOptional = false;
      let isNullable = false;
      if (typeof field !== "function") {
        if (!plain(field)) return null;
        const fd = Object.getOwnPropertyDescriptor(field, "normalize");
        fn = fd && "value" in fd ? fd.value : void 0;
        fallback = Object.getOwnPropertyDescriptor(field, "default");
        const optDesc = Object.getOwnPropertyDescriptor(field, "optional");
        if (optDesc) {
          if (!("value" in optDesc) || optDesc.value !== void 0 && typeof optDesc.value !== "boolean") return null;
          isOptional = optDesc.value === true;
        }
        const nullDesc = Object.getOwnPropertyDescriptor(field, "nullable");
        if (nullDesc) {
          if (!("value" in nullDesc) || nullDesc.value !== void 0 && typeof nullDesc.value !== "boolean") return null;
          isNullable = nullDesc.value === true;
        }
      }
      if (typeof fn !== "function") return null;
      knownKeys.add(key);
      compiled.push({
        key,
        fn,
        isNested: Object.prototype.hasOwnProperty.call(fn, NESTED_NORMALIZER),
        fallback,
        isOptional,
        isNullable
      });
    }
    return { fields: compiled, knownKeys, rejectUnknown };
  } catch {
    return null;
  }
}
function createRecordNormalizer(schema, options = {}) {
  const compiled = tryCompileRecordSchema(schema, options);
  const normalizer = ((input) => {
    if (!compiled) return normalizeRecord(input, schema, options);
    const errors = [];
    const data = {};
    try {
      if (!plain(input)) return { success: false, errors: [error([], "INVALID_RECORD")] };
      const { fields, knownKeys, rejectUnknown } = compiled;
      for (const field of fields) {
        applyCompiledField(input, field, data, errors);
      }
      for (const key of Reflect.ownKeys(input)) {
        const own2 = Object.getOwnPropertyDescriptor(input, key);
        if (own2 && !("value" in own2)) errors.push(error([String(key)], "ACCESSOR"));
        else if (rejectUnknown && (typeof key !== "string" || !knownKeys.has(key))) errors.push(error([String(key)], "UNKNOWN_FIELD"));
      }
    } catch {
      errors.push(error([], "INVALID_RECORD"));
    }
    return errors.length ? { success: false, errors } : { success: true, data };
  });
  Object.defineProperty(normalizer, NESTED_NORMALIZER, { value: true, enumerable: false, writable: false, configurable: false });
  return normalizer;
}
function createArrayNormalizer(itemNormalizer, options = {}) {
  const normalizer = ((input) => {
    const result = normalizeArray(input, itemNormalizer, options);
    return result.success ? { success: true, data: result.data } : { success: false, errors: result.errors };
  });
  Object.defineProperty(normalizer, NESTED_NORMALIZER, { value: true, enumerable: false, writable: false, configurable: false });
  return normalizer;
}

// src/modules/security/redirect.ts
function isSafeRedirectUrl(value, options = {}) {
  try {
    if (!options || typeof options !== "object" || options.allowRelative !== void 0 && typeof options.allowRelative !== "boolean" || options.allowedOrigins !== void 0 && (!Array.isArray(options.allowedOrigins) || !options.allowedOrigins.every((origin) => typeof origin === "string"))) return false;
    if (typeof value !== "string" || !value || /[\s\\\u0000-\u001f\u007f]/u.test(value) || /%(?:0[0-9a-f]|1[0-9a-f]|7f|2f|5c|25)/i.test(value)) return false;
    encodeURI(value);
    decodeURIComponent(value);
    if (value.startsWith("/")) return options.allowRelative !== false && !value.startsWith("//");
    if (!/^https?:\/\//i.test(value)) return false;
    try {
      const target = new URL(value);
      if (target.username || target.password) return false;
      return (options.allowedOrigins ?? []).some((origin) => {
        const allowed = new URL(origin);
        return !allowed.username && !allowed.password && allowed.pathname === "/" && !allowed.search && !allowed.hash && (allowed.protocol === "https:" || allowed.protocol === "http:") && allowed.origin === target.origin;
      });
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}
function getSafeRedirectTarget(value, options) {
  try {
    const fallback = options.fallback;
    if (!isSafeRedirectUrl(fallback, options)) throw new TypeError();
    return typeof value === "string" && isSafeRedirectUrl(value, options) ? value : fallback;
  } catch {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "Invalid redirect fallback: fallback must itself be a safe redirect target under the given options");
  }
}

// src/modules/security/redaction.ts
var DEFAULT_SENSITIVE_QUERY_KEYS = [
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "auth_token",
  "csrf_token",
  "jwt",
  "authorization",
  "auth",
  "code",
  "code_verifier",
  "password",
  "passwd",
  "pwd",
  "secret",
  "client_secret",
  "client_assertion",
  "assertion",
  "private_key",
  "api_key",
  "api-key",
  "apikey",
  "x-api-key",
  "session",
  "session_id",
  "sessionid",
  "sid",
  "signature",
  "sig",
  "x-amz-signature",
  "x-amz-credential",
  "x-amz-security-token",
  "x-goog-signature",
  "x-goog-credential"
];
function redactSensitiveFields(value, options) {
  try {
    if (!options || typeof options !== "object" || options.keys === void 0 && options.keyPatterns === void 0 || options.keys !== void 0 && (!Array.isArray(options.keys) || !options.keys.every((key) => typeof key === "string")) || options.keyPatterns !== void 0 && (!Array.isArray(options.keyPatterns) || !options.keyPatterns.every((pattern) => pattern instanceof RegExp)) || options.replacement !== void 0 && typeof options.replacement !== "string" || options.caseSensitive !== void 0 && typeof options.caseSensitive !== "boolean" || options.mask !== void 0 && typeof options.mask !== "function") throw new TypeError();
    const seen = /* @__PURE__ */ new WeakMap();
    const keys = new Set((options.keys ?? []).map((key) => options.caseSensitive ? key : key.toLowerCase()));
    const patterns = (options.keyPatterns ?? []).map((pattern) => new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "")));
    const replacement = options.replacement ?? "[REDACTED]";
    const mask = options.mask;
    const clone = (node) => {
      if (typeof node === "function" || typeof node === "symbol") throw new TypeError();
      if (node === null || typeof node !== "object") return node;
      const cached2 = seen.get(node);
      if (cached2) return cached2;
      const prototype = Object.getPrototypeOf(node);
      if (prototype === Date.prototype) {
        if (Reflect.ownKeys(node).length) throw new TypeError();
        const copy = new Date(Date.prototype.getTime.call(node));
        seen.set(node, copy);
        return copy;
      }
      if (Array.isArray(node) ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) throw new TypeError();
      const output = Array.isArray(node) ? [] : Object.create(prototype);
      seen.set(node, output);
      for (const key of Reflect.ownKeys(node)) {
        const descriptor = Object.getOwnPropertyDescriptor(node, key);
        if (!descriptor || !("value" in descriptor)) throw new TypeError();
        const matches = typeof key === "string" && (keys.has(options.caseSensitive ? key : key.toLowerCase()) || patterns.some((pattern) => pattern.test(key)));
        let nextValue;
        if (matches) {
          if (mask) {
            const masked = mask(descriptor.value, key);
            if (typeof masked !== "string") throw new TypeError();
            nextValue = masked;
          } else {
            nextValue = replacement;
          }
        } else {
          nextValue = clone(descriptor.value);
        }
        Object.defineProperty(output, key, { ...descriptor, value: nextValue });
      }
      return output;
    };
    return clone(value);
  } catch {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "Unsupported value for redaction: input, replacement and mask output must be plain data, arrays, Dates or primitives");
  }
}
function sanitizeUrlForLogging(value, options = {}) {
  try {
    if (!options || typeof options !== "object" || options.sensitiveQueryKeys !== void 0 && (!Array.isArray(options.sensitiveQueryKeys) || !options.sensitiveQueryKeys.every((key) => typeof key === "string")) || options.replacement !== void 0 && typeof options.replacement !== "string" || options.caseSensitive !== void 0 && typeof options.caseSensitive !== "boolean" || options.preserveFragment !== void 0 && typeof options.preserveFragment !== "boolean") return "[INVALID_URL]";
    if (typeof value !== "string") return "[INVALID_URL]";
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "[INVALID_URL]";
    url.username = "";
    url.password = "";
    if (!options.preserveFragment) url.hash = "";
    const keys = new Set((options.sensitiveQueryKeys ?? DEFAULT_SENSITIVE_QUERY_KEYS).map((key) => options.caseSensitive ? key : key.toLowerCase()));
    const params = new URLSearchParams();
    url.searchParams.forEach((entry, key) => params.append(key, keys.has(options.caseSensitive ? key : key.toLowerCase()) ? options.replacement ?? "[REDACTED]" : entry));
    url.search = params.toString();
    return url.href;
  } catch {
    return "[INVALID_URL]";
  }
}

// src/modules/security/constant-time.ts
function constantTimeEqual(a, b) {
  let left;
  let right;
  if (typeof a === "string" && typeof b === "string") {
    const length = Math.max(a.length, b.length);
    let difference2 = a.length ^ b.length;
    for (let i = 0; i < length; i++) difference2 |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return difference2 === 0;
  } else if (a instanceof Uint8Array && b instanceof Uint8Array) {
    left = a;
    right = b;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "constantTimeEqual requires two strings or two Uint8Arrays");
  }
  const maxLength = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < maxLength; i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

// src/modules/security/filename.ts
var CONTROL_AND_BIDI = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
var CONTROL_AND_BIDI_CHECK = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
var FORBIDDEN_FILENAME_CHARS = /[<>:"/\\|?*]/g;
var FORBIDDEN_FILENAME_CHECK = /[<>:"/\\|?*]/;
var WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])\s*(?:\.|$)/i;
var isEdgeDotOrSpace = (ch) => ch === "." || ch.trim().length === 0;
var trimEdgeDotsAndSpaces = (value) => {
  let start = 0;
  let end = value.length;
  while (start < end && isEdgeDotOrSpace(value[start])) start++;
  while (end > start && isEdgeDotOrSpace(value[end - 1])) end--;
  return start === 0 && end === value.length ? value : value.slice(start, end);
};
var trimTrailingDotsAndSpaces = (value) => {
  let end = value.length;
  while (end > 0 && isEdgeDotOrSpace(value[end - 1])) end--;
  return end === value.length ? value : value.slice(0, end);
};
var takeCharacters = (text, maxLength, maxBytes) => {
  let result = "";
  let count = 0;
  let bytes = 0;
  for (const character of text) {
    bytes += utf8ByteLength(character);
    if (++count > maxLength || bytes > maxBytes) break;
    result += character;
  }
  return result;
};
var truncateFilename = (name, maxLength, maxBytes) => {
  if (name.length <= maxLength && (maxBytes === Infinity || name.length * 3 <= maxBytes || utf8ByteLength(name) <= maxBytes)) {
    return name;
  }
  const whole = takeCharacters(name, maxLength, maxBytes);
  if (whole === name) return name;
  const lastDot = name.lastIndexOf(".");
  if (lastDot > 0 && lastDot < name.length - 1) {
    const extension = name.slice(lastDot);
    const stem = trimTrailingDotsAndSpaces(
      takeCharacters(name.slice(0, lastDot), maxLength - Array.from(extension).length, maxBytes - utf8ByteLength(extension))
    );
    if (stem.length > 0) return `${stem}${extension}`;
  }
  return trimTrailingDotsAndSpaces(whole) || "_";
};
function sanitizeFilename(filename, options = {}) {
  assertString(filename, "filename");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { replacement = "_", fallback = "file", maxLength = 255 } = options;
  if (typeof replacement !== "string" || CONTROL_AND_BIDI_CHECK.test(replacement) || FORBIDDEN_FILENAME_CHECK.test(replacement)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.replacement must be a safe string, received ${describeValue(replacement)}`);
  }
  if (typeof fallback !== "string" || trimEdgeDotsAndSpaces(fallback).length === 0 || CONTROL_AND_BIDI_CHECK.test(fallback) || FORBIDDEN_FILENAME_CHECK.test(fallback)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.fallback must be a non-empty safe filename, received ${describeValue(fallback)}`);
  }
  assertInteger(maxLength, "options.maxLength");
  if (maxLength < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxLength must be a positive integer, received ${describeValue(maxLength)}`);
  }
  let cleaned = trimEdgeDotsAndSpaces(
    filename.replace(CONTROL_AND_BIDI, "").replace(FORBIDDEN_FILENAME_CHARS, replacement).replace(/\s+/g, " ")
  );
  if (cleaned.length === 0) cleaned = fallback;
  if (WINDOWS_RESERVED_NAME.test(cleaned)) {
    cleaned = `${trimEdgeDotsAndSpaces(replacement) || "_"}${cleaned}`;
  }
  const maxBytes = options.maxLength === void 0 ? 255 : Infinity;
  const fitted = truncateFilename(cleaned, maxLength, maxBytes);
  if (!WINDOWS_RESERVED_NAME.test(fitted)) return fitted;
  const prefix = trimEdgeDotsAndSpaces(replacement) || "_";
  const neutralized = truncateFilename(`${prefix}${fitted}`, maxLength, maxBytes);
  return WINDOWS_RESERVED_NAME.test(neutralized) ? truncateFilename(`_${fitted}`, maxLength, maxBytes) : neutralized;
}
function isSafeRelativePath(path) {
  if (typeof path !== "string" || path.length === 0) return false;
  if (CONTROL_AND_BIDI_CHECK.test(path)) return false;
  if (path.includes("\\") || path.startsWith("/") || path.endsWith("/")) return false;
  if (/^[A-Za-z]:/.test(path)) return false;
  const segments = path.split("/");
  for (const segment of segments) {
    if (trimTrailingDotsAndSpaces(segment).length === 0) return false;
  }
  return true;
}

// src/modules/security/csv-options.ts
var DEFAULT_CSV_MAX_BYTES = 1048576;
var DEFAULT_CSV_MAX_ROWS = 1e5;
var resolveCsvOptions = (options) => {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ",", protectFormulas = true } = options;
  if (typeof delimiter !== "string" || delimiter.length !== 1 || delimiter === '"' || delimiter === "\r" || delimiter === "\n") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a single character other than quote or newline, received ${describeValue(delimiter)}`);
  }
  assertBoolean(protectFormulas, "options.protectFormulas");
  return { delimiter, protectFormulas };
};

// src/modules/security/csv.ts
var FORMULA_TRIGGER = /^[\s\uFEFF]*[=+\-@\t\r]/;
function escapeResolvedCsvCell(value, options) {
  if (value === null || value === void 0) return "";
  let text;
  let isStringLike = false;
  if (typeof value === "string") {
    text = value;
    isStringLike = true;
  } else if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
    text = String(value);
  } else if (value instanceof Date) {
    text = Number.isNaN(value.getTime()) ? "" : value.toISOString();
  } else {
    text = String(value);
    isStringLike = true;
  }
  if (options.protectFormulas && isStringLike && FORMULA_TRIGGER.test(text)) {
    text = `'${text}`;
  }
  if (text.includes(options.delimiter) || text.includes('"') || text.includes("\n") || text.includes("\r")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}
function escapeCsvCell(value, options = {}) {
  return escapeResolvedCsvCell(value, resolveCsvOptions(options));
}
function formatCsvRow(values, options = {}) {
  assertArray(values, "values");
  const resolved = resolveCsvOptions(options);
  return values.map((cell) => escapeResolvedCsvCell(cell, resolved)).join(resolved.delimiter);
}
function parseCsv(input, options = {}) {
  assertString(input, "input");
  assertObject(options, "options");
  const {
    delimiter = ",",
    headers = false,
    stripBom = true,
    skipEmptyLines = false,
    maxBytes = DEFAULT_CSV_MAX_BYTES,
    maxRows = DEFAULT_CSV_MAX_ROWS
  } = options;
  assertString(delimiter, "options.delimiter");
  if (delimiter.length !== 1 || delimiter === "\n" || delimiter === "\r" || delimiter === '"') {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a single non-quote, non-newline character, received ${describeValue(delimiter)}`);
  }
  assertBoolean(headers, "options.headers");
  assertBoolean(stripBom, "options.stripBom");
  assertBoolean(skipEmptyLines, "options.skipEmptyLines");
  assertInteger(maxBytes, "options.maxBytes");
  if (maxBytes < 1 || maxBytes > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxBytes must be between 1 and ${Number.MAX_SAFE_INTEGER}, received ${describeValue(maxBytes)}`);
  }
  assertInteger(maxRows, "options.maxRows");
  if (maxRows < 1 || maxRows > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxRows must be between 1 and ${Number.MAX_SAFE_INTEGER}, received ${describeValue(maxRows)}`);
  }
  if (input.length * 3 > maxBytes) {
    const byteLength = utf8ByteLength(input);
    if (byteLength > maxBytes) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds options.maxBytes (${byteLength} > ${maxBytes})`);
    }
  }
  const text = stripBom && input.charCodeAt(0) === 65279 ? input.slice(1) : input;
  const len = text.length;
  if (len === 0) {
    return [];
  }
  const delimCode = delimiter.charCodeAt(0);
  const rows = [];
  let row = [];
  let rowHadQuotes = false;
  const commitRow = () => {
    const isEmptyLine = !rowHadQuotes && row.length === 1 && row[0] === "";
    if (!skipEmptyLines || !isEmptyLine) {
      if (rows.length >= maxRows) {
        throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds options.maxRows (${maxRows})`);
      }
      rows.push(row);
    }
    row = [];
    rowHadQuotes = false;
  };
  let i = 0;
  let expectField = true;
  while (i < len) {
    const firstCode = text.charCodeAt(i);
    if (firstCode === 34) {
      rowHadQuotes = true;
      i++;
      let chunkStart = i;
      let field = "";
      let closed = false;
      while (i < len) {
        const quoteIdx = text.indexOf('"', i);
        if (quoteIdx === -1) {
          throw codedTypeError("ERR_INVALID_FORMAT", "Unterminated quoted CSV field");
        }
        if (quoteIdx + 1 < len && text.charCodeAt(quoteIdx + 1) === 34) {
          field += text.slice(chunkStart, quoteIdx) + '"';
          i = quoteIdx + 2;
          chunkStart = i;
        } else {
          field = field.length === 0 ? text.slice(chunkStart, quoteIdx) : field + text.slice(chunkStart, quoteIdx);
          i = quoteIdx + 1;
          closed = true;
          break;
        }
      }
      if (!closed) {
        throw codedTypeError("ERR_INVALID_FORMAT", "Unterminated quoted CSV field");
      }
      row.push(field);
      if (i >= len) {
        expectField = false;
        commitRow();
        break;
      }
      const nextCode = text.charCodeAt(i);
      if (nextCode === delimCode) {
        i++;
        expectField = true;
      } else if (nextCode === 13) {
        i += i + 1 < len && text.charCodeAt(i + 1) === 10 ? 2 : 1;
        expectField = false;
        commitRow();
      } else if (nextCode === 10) {
        i++;
        expectField = false;
        commitRow();
      } else {
        throw codedTypeError("ERR_INVALID_FORMAT", `Unexpected character ${JSON.stringify(text[i])} after closing CSV quote at index ${i}`);
      }
    } else {
      const fieldStart = i;
      while (i < len) {
        const code = text.charCodeAt(i);
        if (code === delimCode || code === 10 || code === 13) break;
        if (code === 34) {
          throw codedTypeError("ERR_INVALID_FORMAT", `Unexpected quote inside unquoted CSV field at index ${i}`);
        }
        i++;
      }
      row.push(text.slice(fieldStart, i));
      if (i >= len) {
        expectField = false;
        commitRow();
        break;
      }
      const sepCode = text.charCodeAt(i);
      if (sepCode === delimCode) {
        i++;
        expectField = true;
      } else if (sepCode === 13) {
        i += i + 1 < len && text.charCodeAt(i + 1) === 10 ? 2 : 1;
        expectField = false;
        commitRow();
      } else {
        i++;
        expectField = false;
        commitRow();
      }
    }
  }
  if (expectField && row.length > 0) {
    row.push("");
    commitRow();
  }
  if (!headers) {
    return rows;
  }
  if (rows.length === 0) {
    return [];
  }
  const headerRow = rows[0];
  const headerLen = headerRow.length;
  const records = new Array(rows.length - 1);
  for (let r = 1; r < rows.length; r++) {
    const current = rows[r];
    const record = {};
    for (let c = 0; c < headerLen; c++) {
      const key = headerRow[c];
      const value = current[c] ?? "";
      if (key === "__proto__") {
        Object.defineProperty(record, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true
        });
      } else {
        record[key] = value;
      }
    }
    records[r - 1] = record;
  }
  return records;
}

// src/modules/security/csv-stringify.ts
var resolveLimit = (value, name, fallback) => {
  if (value === void 0) return fallback;
  assertInteger(value, `options.${name}`);
  if (value < 1 || value > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.${name} must be a positive safe integer, received ${describeValue(value)}`);
  }
  return value;
};
var exceeds = (name, limit) => codedRangeError("ERR_OUT_OF_RANGE", `CSV output exceeds options.${name} (${limit})`);
var resolveHeaderList = (headers) => {
  const names = [];
  for (let i = 0; i < headers.length; i++) {
    const name = headers[i];
    if (typeof name !== "string") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.headers must be a boolean or an array of strings; entry ${i} is ${describeValue(name)}`);
    }
    names.push(name);
  }
  if (names.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.headers must not be an empty array");
  if (new Set(names).size !== names.length) throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.headers must not contain duplicates");
  return names;
};
var assertPlainObject = (row, index) => {
  if (typeof row === "object" && row !== null) {
    const prototype = Object.getPrototypeOf(row);
    if (prototype === null || Object.getPrototypeOf(prototype) === null) return row;
  }
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only arrays or only plain objects; row ${index} is neither`);
};
var readField = (row, key, index) => {
  const descriptor = Object.getOwnPropertyDescriptor(row, key);
  if (!descriptor?.enumerable) return void 0;
  if (!("value" in descriptor)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only data properties; row ${index} has an accessor for ${describeValue(key)}`);
  }
  return descriptor.value;
};
function stringifyCsv(rows, options = {}) {
  assertArray(rows, "rows");
  assertObject(options, "options");
  const cellOptions = resolveCsvOptions(options);
  const { delimiter } = cellOptions;
  const { headers, newline = "\n", includeBom = false } = options;
  if (newline !== "\n" && newline !== "\r\n") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.newline must be "\\n" or "\\r\\n", received ${describeValue(newline)}`);
  }
  assertBoolean(includeBom, "options.includeBom");
  if (headers !== void 0 && typeof headers !== "boolean" && !Array.isArray(headers)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.headers must be a boolean or an array of strings, received ${describeValue(headers)}`);
  }
  const maxRows = resolveLimit(options.maxRows, "maxRows", DEFAULT_CSV_MAX_ROWS);
  const maxBytes = resolveLimit(options.maxBytes, "maxBytes", DEFAULT_CSV_MAX_BYTES);
  const maxColumns = resolveLimit(options.maxColumns, "maxColumns", 1024);
  const maxCells = resolveLimit(options.maxCells, "maxCells", 1e6);
  if (rows.length > maxRows) throw exceeds("maxRows", maxRows);
  const lines = [];
  let bytes = includeBom ? 3 : 0;
  if (bytes > maxBytes) throw exceeds("maxBytes", maxBytes);
  let upperBytes = bytes;
  let exactBytes = false;
  let cells = 0;
  const separatorBytes = utf8ByteLength(delimiter);
  const recomputeExactBytes = (rowFixedBytes, currentFields) => {
    let total = includeBom ? 3 : 0;
    for (let j = 0; j < lines.length; j++) {
      if (j > 0) total += newline.length;
      total += utf8ByteLength(lines[j]);
    }
    total += rowFixedBytes;
    for (let j = 0; j < currentFields.length; j++) {
      total += utf8ByteLength(currentFields[j]);
    }
    return total;
  };
  const writeRecord = (count, at) => {
    if (count > maxColumns) throw exceeds("maxColumns", maxColumns);
    cells += count;
    if (cells > maxCells) throw exceeds("maxCells", maxCells);
    const rowFixedBytes = (count - 1) * separatorBytes + (lines.length > 0 ? newline.length : 0);
    bytes += rowFixedBytes;
    upperBytes += rowFixedBytes;
    if (bytes > maxBytes) throw exceeds("maxBytes", maxBytes);
    const fields = [];
    for (let i = 0; i < count; i++) {
      const value = at(i);
      if (typeof value === "string" && bytes + value.length > maxBytes) throw exceeds("maxBytes", maxBytes);
      let field = escapeResolvedCsvCell(value, cellOptions);
      const isBlankRecord = field === "" && count === 1;
      const looksLikeBom = lines.length === 0 && i === 0 && !includeBom && field.charCodeAt(0) === 65279;
      if (isBlankRecord || looksLikeBom) field = `"${field}"`;
      if (!exactBytes) {
        upperBytes += field.length * 3;
        if (upperBytes > maxBytes) {
          exactBytes = true;
          bytes = recomputeExactBytes(rowFixedBytes, fields);
        } else {
          bytes += field.length;
          fields.push(field);
          continue;
        }
      }
      bytes += utf8ByteLength(field);
      if (bytes > maxBytes) throw exceeds("maxBytes", maxBytes);
      fields.push(field);
    }
    lines.push(fields.join(delimiter));
  };
  const list = Array.isArray(headers) ? resolveHeaderList(headers) : void 0;
  if (list) writeRecord(list.length, (i) => list[i]);
  const arrayRows = rows.length > 0 && Array.isArray(rows[0]);
  if (arrayRows && headers === true) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.headers must be false or a list of names when rows are arrays");
  }
  let columns = list;
  let known;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (arrayRows) {
      if (!Array.isArray(row)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only arrays or only plain objects; row ${index} is not an array`);
      if (row.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must have at least one column; row ${index} is empty`);
      if (list && row.length !== list.length) {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must have one cell per header (${list.length}); row ${index} has ${row.length}`);
      }
      writeRecord(row.length, (i) => row[i]);
      continue;
    }
    if (Array.isArray(row)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only arrays or only plain objects; row ${index} is an array`);
    const record = assertPlainObject(row, index);
    if (!list) {
      const keys = Object.keys(record);
      if (!columns) {
        if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must have at least one column; row ${index} is empty`);
        columns = keys;
        known = new Set(keys);
        if (headers !== false) writeRecord(keys.length, (i) => keys[i]);
      }
      const extra = keys.find((key) => !known.has(key));
      if (extra !== void 0) {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must share the first row's keys; row ${index} adds ${describeValue(extra)}. Pass options.headers to select fields`);
      }
    }
    const cols = columns;
    writeRecord(cols.length, (i) => readField(record, cols[i], index));
  }
  const text = lines.join(newline);
  return includeBom ? `\uFEFF${text}` : text;
}

// src/modules/crypto/internal.ts
var HEX_DIGITS = "0123456789abcdef";
function toOwnedBytes(input, argName) {
  if (typeof input === "string" || input instanceof Uint8Array) {
    const bytes = typeof input === "string" ? encodeUtf8(input) : input;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy;
  }
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `${argName} must be a string or Uint8Array, received ${describeValue(input)}`);
}
function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out += HEX_DIGITS[b >>> 4] + HEX_DIGITS[b & 15];
  }
  return out;
}
function resolveEncoding(encoding, defaultEncoding) {
  const value = encoding === void 0 ? defaultEncoding : encoding;
  if (value !== "hex" && value !== "base64url") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.encoding must be "hex" or "base64url", received ${describeValue(value)}`);
  }
  return value;
}
function getWebCrypto() {
  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto API (globalThis.crypto) is unavailable in this runtime");
  }
  return webCrypto;
}
var randomBytes = (length) => getWebCrypto().getRandomValues(new Uint8Array(length));
function getSubtleCrypto() {
  const webCrypto = getWebCrypto();
  if (!webCrypto.subtle || typeof webCrypto.subtle.digest !== "function" || typeof webCrypto.subtle.sign !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto SubtleCrypto (globalThis.crypto.subtle) is unavailable in this runtime");
  }
  return webCrypto.subtle;
}
function toBytes(input) {
  if (typeof input === "string") return encodeUtf8(input);
  if (input instanceof Uint8Array) return input;
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string or Uint8Array, received ${describeValue(input)}`);
}
function assertText2(input, name) {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a string, received a value of type ${typeof input}`);
  }
}
function resolveIntegerOption(value, name, fallback, min, max) {
  if (value === void 0) return fallback;
  assertInteger(value, name);
  if (value < min || value > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be between ${min} and ${max}, received ${describeValue(value)}`);
  }
  return value;
}
function resolveChoice(value, name, fallback, choices) {
  if (value === void 0) return fallback;
  if (!choices.includes(value)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name} must be one of ${choices.map((c) => `"${c}"`).join(", ")}, received ${describeValue(value)}`);
  }
  return value;
}
function resolveFlag(value, name, fallback) {
  if (value === void 0) return fallback;
  if (typeof value !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a boolean, received ${describeValue(value)}`);
  }
  return value;
}
var DEFAULT_DECODED_BYTES = 1048576;
var MAX_DECODED_BYTES = 67108864;
function assertDecodedSize(size, maxBytes) {
  if (size > maxBytes) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `input decodes to ${size} bytes and exceeds the limit of ${maxBytes}`);
  }
}
var MAX_ID_TIMESTAMP = 281474976710655;
function resolveIdTimestamp(timestamp) {
  let ms;
  if (timestamp instanceof Date) {
    ms = timestamp.getTime();
    if (!Number.isFinite(ms)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.timestamp must be a valid Date");
    }
  } else if (typeof timestamp === "number") {
    if (!Number.isInteger(timestamp)) {
      throw codedTypeError("ERR_NOT_INTEGER", `options.timestamp must be an integer millisecond timestamp, received ${describeValue(timestamp)}`);
    }
    ms = timestamp;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.timestamp must be a number or Date, received ${describeValue(timestamp)}`);
  }
  if (ms < 0 || ms > MAX_ID_TIMESTAMP) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.timestamp must be between 0 and ${MAX_ID_TIMESTAMP}, received ${describeValue(ms)}`);
  }
  return ms;
}
var CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// src/modules/crypto/base64url.ts
var BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var BASE64URL_DECODE = /* @__PURE__ */ (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();
function encodeBase64Url(input) {
  const bytes = toBytes(input);
  const len = bytes.length;
  let out = "";
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2];
    out += BASE64URL_ALPHABET[n >>> 18 & 63] + BASE64URL_ALPHABET[n >>> 12 & 63] + BASE64URL_ALPHABET[n >>> 6 & 63] + BASE64URL_ALPHABET[n & 63];
  }
  const rem = len - i;
  if (rem > 0) {
    const n = bytes[i] << 16 | (bytes[i + 1] ?? 0) << 8;
    out += BASE64URL_ALPHABET[n >>> 18] + BASE64URL_ALPHABET[n >>> 12 & 63];
    if (rem === 2) out += BASE64URL_ALPHABET[n >>> 6 & 63];
  }
  return out;
}
function decodeBase64Url(input) {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string, received ${describeValue(input)}`);
  }
  const len = input.length;
  const rem = len & 3;
  if (rem === 1) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input is not valid unpadded base64url text (invalid length)");
  }
  const out = new Uint8Array(Math.floor(len * 3 / 4));
  let outPos = 0;
  const decodeChar = (index) => {
    const code = input.charCodeAt(index);
    const val = code < 128 ? BASE64URL_DECODE[code] : -1;
    if (val < 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", `input contains invalid base64url character at index ${index}`);
    }
    return val;
  };
  let i = 0;
  const fullLimit = len - rem;
  for (; i < fullLimit; i += 4) {
    const n = decodeChar(i) << 18 | decodeChar(i + 1) << 12 | decodeChar(i + 2) << 6 | decodeChar(i + 3);
    out[outPos++] = n >>> 16 & 255;
    out[outPos++] = n >>> 8 & 255;
    out[outPos++] = n & 255;
  }
  if (rem > 0) {
    const n = decodeChar(i) << 18 | decodeChar(i + 1) << 12 | (rem === 3 ? decodeChar(i + 2) << 6 : 0);
    if ((n & (rem === 3 ? 255 : 65535)) !== 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", "input has non-canonical trailing base64url bits");
    }
    out[outPos++] = n >>> 16;
    if (rem === 3) out[outPos] = n >>> 8;
  }
  return out;
}

// src/modules/crypto/uuidv7.ts
var MAX_UUIDV7_BACKWARD_DRIFT_MS = 1e4;
var lastUuidV7Ms = -1;
var lastUuidV7Seq = 0;
function generateUuidV7(options = {}) {
  assertObject(options, "options");
  const hasExplicitTimestamp = options.timestamp !== void 0;
  let ms = resolveIdTimestamp(hasExplicitTimestamp ? options.timestamp : Date.now());
  const bytes = randomBytes(16);
  if (!hasExplicitTimestamp) {
    if (ms > lastUuidV7Ms || lastUuidV7Ms - ms > MAX_UUIDV7_BACKWARD_DRIFT_MS) {
      lastUuidV7Ms = ms;
      lastUuidV7Seq = (bytes[6] & 7) << 8 | bytes[7];
    } else {
      lastUuidV7Seq++;
      if (lastUuidV7Seq > 4095) {
        if (lastUuidV7Ms >= MAX_ID_TIMESTAMP) {
          lastUuidV7Seq = 4095;
          throw codedRangeError("ERR_OUT_OF_RANGE", `options.timestamp must be between 0 and ${MAX_ID_TIMESTAMP}, received ${describeValue(lastUuidV7Ms + 1)}`);
        }
        lastUuidV7Ms++;
        lastUuidV7Seq = (bytes[6] & 7) << 8 | bytes[7];
      }
      ms = lastUuidV7Ms;
    }
    bytes[6] = 112 | lastUuidV7Seq >>> 8 & 15;
    bytes[7] = lastUuidV7Seq & 255;
  } else {
    bytes[6] = bytes[6] & 15 | 112;
  }
  bytes[8] = bytes[8] & 63 | 128;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms;
    ms = Math.floor(ms / 256);
  }
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
var UUIDV7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function extractUuidV7Timestamp(uuid) {
  assertText2(uuid, "uuid");
  if (uuid.length !== 36 || !UUIDV7_RE.test(uuid)) {
    throw codedTypeError("ERR_INVALID_FORMAT", "uuid must be an RFC 9562 version 7 UUID");
  }
  return Number.parseInt(uuid.slice(0, 8) + uuid.slice(9, 13), 16);
}

// src/modules/crypto/hmac.ts
var encodeBinary = (bytes, encoding) => encoding === "hex" ? bytesToHex(bytes) : encodeBase64Url(bytes);
var importHmacKey = async (secret, usage) => {
  try {
    return await getSubtleCrypto().importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, [usage]);
  } finally {
    secret.fill(0);
  }
};

// src/modules/crypto/token.ts
function generateToken(byteLength = 32, options = {}) {
  if (typeof byteLength !== "number" || !Number.isFinite(byteLength)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `byteLength must be a finite integer, received ${describeValue(byteLength)}`);
  }
  if (!Number.isInteger(byteLength)) {
    throw codedTypeError("ERR_NOT_INTEGER", `byteLength must be an integer, received ${describeValue(byteLength)}`);
  }
  if (byteLength < 1 || byteLength > 1024) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `byteLength must be between 1 and 1024, received ${describeValue(byteLength)}`);
  }
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "base64url");
  return encodeBinary(randomBytes(byteLength), encoding);
}

// src/modules/crypto/digest.ts
async function sha256(input, options = {}) {
  const bytes = toOwnedBytes(input, "input");
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "hex");
  return encodeBinary(new Uint8Array(await getSubtleCrypto().digest("SHA-256", bytes)), encoding);
}
async function hmacSha256(secret, message, options = {}) {
  const keyBytes = toOwnedBytes(secret, "secret");
  if (keyBytes.byteLength === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "secret must not be empty");
  }
  const msgBytes = toOwnedBytes(message, "message");
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "hex");
  const key = await importHmacKey(keyBytes, "sign");
  return encodeBinary(new Uint8Array(await getSubtleCrypto().sign("HMAC", key, msgBytes)), encoding);
}
async function verifyHmacSha256(secret, message, signature, options = {}) {
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "hex");
  const prefix = options.prefix ?? "";
  if (typeof prefix !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.prefix must be a string, received ${describeValue(prefix)}`);
  }
  const expected2 = await hmacSha256(secret, message, { encoding });
  if (typeof signature !== "string") return false;
  if (prefix.length > 0 && !signature.startsWith(prefix)) return false;
  const candidate = prefix.length > 0 ? signature.slice(prefix.length) : signature;
  return constantTimeEqual(expected2, encoding === "hex" ? candidate.toLowerCase() : candidate);
}

// src/modules/crypto/base32.ts
var RFC4648 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
var ALPHABETS = ["rfc4648", "crockford"];
function encodeBase32(input, options = {}) {
  assertObject(options, "options");
  const alphabet = resolveChoice(options.alphabet, "options.alphabet", "rfc4648", ALPHABETS);
  const padding = resolveFlag(options.padding, "options.padding", alphabet === "rfc4648");
  const symbols = alphabet === "rfc4648" ? RFC4648 : CROCKFORD;
  const bytes = toBytes(input);
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8 | bytes[i]) & 4095;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += symbols[buffer >>> bits & 31];
    }
  }
  if (bits > 0) out += symbols[buffer << 5 - bits & 31];
  return padding ? out.padEnd(Math.ceil(out.length / 8) * 8, "=") : out;
}
function decodeBase32(input, options = {}) {
  assertText2(input, "input");
  assertObject(options, "options");
  const alphabet = resolveChoice(options.alphabet, "options.alphabet", "rfc4648", ALPHABETS);
  const maxBytes = resolveIntegerOption(options.maxBytes, "options.maxBytes", DEFAULT_DECODED_BYTES, 1, MAX_DECODED_BYTES);
  let length = input.length;
  while (length > 0 && input.length - length < 7 && input.charCodeAt(length - 1) === 61) length--;
  const tail = length % 8;
  const padded = length !== input.length;
  if (padded && (input.length % 8 !== 0 || tail === 0) || tail === 1 || tail === 3 || tail === 6) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input must have a valid Base32 length and either complete padding or none");
  }
  const size = Math.floor(length * 5 / 8);
  assertDecodedSize(size, maxBytes);
  const symbols = alphabet === "rfc4648" ? RFC4648 : CROCKFORD;
  const lookup = new Int8Array(128).fill(-1);
  for (let i = 0; i < 32; i++) {
    lookup[symbols.charCodeAt(i)] = i;
    lookup[symbols.charCodeAt(i) | 32] = i;
  }
  if (alphabet === "crockford") {
    for (const alias of "IiLl") lookup[alias.charCodeAt(0)] = 1;
    for (const alias of "Oo") lookup[alias.charCodeAt(0)] = 0;
  }
  const out = new Uint8Array(size);
  let buffer = 0;
  let bits = 0;
  let written = 0;
  for (let i = 0; i < length; i++) {
    const value = lookup[input.charCodeAt(i)] ?? -1;
    if (value < 0) throw codedTypeError("ERR_INVALID_FORMAT", `input must contain only Base32 characters; invalid character at index ${i}`);
    buffer = (buffer << 5 | value) & 4095;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = buffer >>> bits & 255;
    }
  }
  if ((buffer & (1 << bits) - 1) !== 0) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input must not have non-zero trailing bits");
  }
  return out;
}

// src/modules/crypto/base58.ts
var BITCOIN = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
var RIPPLE = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
var MAX_BYTES = 4096;
var CHARS_PER_BYTE = 1.3657;
var ENCODE_LIMB = 656356768;
var DECODE_LIMB = 16777216;
var resolveBase58 = (options) => {
  assertObject(options, "options");
  const alphabet = resolveChoice(options.alphabet, "options.alphabet", "bitcoin", ["bitcoin", "ripple"]);
  return {
    symbols: alphabet === "bitcoin" ? BITCOIN : RIPPLE,
    maxBytes: resolveIntegerOption(options.maxBytes, "options.maxBytes", MAX_BYTES, 1, MAX_BYTES)
  };
};
var multiplyAdd = (limbs, factor, carry, base) => {
  for (let i = 0; i < limbs.length; i++) {
    const value = limbs[i] * factor + carry;
    carry = Math.floor(value / base);
    limbs[i] = value - carry * base;
  }
  if (carry > 0) limbs.push(carry);
};
function encodeBase58(input, options = {}) {
  const { symbols, maxBytes } = resolveBase58(options);
  const bytes = typeof input === "string" && input.length > maxBytes ? void 0 : toBytes(input);
  if (!bytes || bytes.length > maxBytes) throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds the limit of ${maxBytes} bytes`);
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const limbs = [];
  for (let i = zeros; i < bytes.length; i++) multiplyAdd(limbs, 256, bytes[i], ENCODE_LIMB);
  let digits = "";
  for (let i = 0; i < limbs.length; i++) {
    let limb = limbs[i];
    const last2 = i === limbs.length - 1;
    for (let d = 0; last2 ? limb > 0 : d < 5; d++) {
      digits = symbols[limb % 58] + digits;
      limb = Math.floor(limb / 58);
    }
  }
  return symbols[0].repeat(zeros) + digits;
}
function decodeBase58(input, options = {}) {
  assertText2(input, "input");
  const { symbols, maxBytes } = resolveBase58(options);
  if (input.length > Math.ceil(maxBytes * CHARS_PER_BYTE)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds the limit of ${maxBytes} decoded bytes`);
  }
  let zeros = 0;
  while (zeros < input.length && input[zeros] === symbols[0]) zeros++;
  const limbs = [];
  for (let i = zeros; i < input.length; i++) {
    const value = symbols.indexOf(input[i]);
    if (value < 0) throw codedTypeError("ERR_INVALID_FORMAT", `input must contain only Base58 characters; invalid character at index ${i}`);
    multiplyAdd(limbs, 58, value, DECODE_LIMB);
  }
  const tail = [];
  for (const limb of limbs) tail.push(limb & 255, limb >>> 8 & 255, limb >>> 16);
  while (tail.length > 0 && tail[tail.length - 1] === 0) tail.pop();
  assertDecodedSize(zeros + tail.length, maxBytes);
  const out = new Uint8Array(zeros + tail.length);
  for (let i = 0; i < tail.length; i++) out[out.length - 1 - i] = tail[i];
  return out;
}

// src/modules/crypto/hex.ts
var nibble = (code) => {
  if (code >= 48 && code <= 57) return code - 48;
  const lower = code | 32;
  return lower >= 97 && lower <= 102 ? lower - 87 : -1;
};
function encodeHex(input, options = {}) {
  assertObject(options, "options");
  const prefix = resolveFlag(options.prefix, "options.prefix", false);
  return (prefix ? "0x" : "") + bytesToHex(toBytes(input));
}
function decodeHex(input, options = {}) {
  assertText2(input, "input");
  assertObject(options, "options");
  const prefix = resolveChoice(options.prefix, "options.prefix", "optional", ["optional", "required", "forbidden"]);
  const maxBytes = resolveIntegerOption(options.maxBytes, "options.maxBytes", DEFAULT_DECODED_BYTES, 1, MAX_DECODED_BYTES);
  const prefixed = input.startsWith("0x");
  if (prefix === "required" && !prefixed) throw codedTypeError("ERR_INVALID_FORMAT", 'input must start with "0x"');
  if (prefix === "forbidden" && prefixed) throw codedTypeError("ERR_INVALID_FORMAT", 'input must not start with "0x"');
  const start = prefixed ? 2 : 0;
  const digits = input.length - start;
  if (digits % 2 !== 0) throw codedTypeError("ERR_INVALID_FORMAT", "input must contain an even number of hexadecimal digits");
  assertDecodedSize(digits / 2, maxBytes);
  const out = new Uint8Array(digits / 2);
  for (let i = 0; i < out.length; i++) {
    const high = nibble(input.charCodeAt(start + 2 * i));
    const low = nibble(input.charCodeAt(start + 2 * i + 1));
    if (high < 0 || low < 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", `input must contain only hexadecimal digits; invalid character near index ${start + 2 * i}`);
    }
    out[i] = high << 4 | low;
  }
  return out;
}

// src/modules/crypto/ulid.ts
var MAX_BACKWARD_DRIFT_MS = 1e4;
var RANDOM_LIMIT = 1208925819614629174706176n;
var ULID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i;
var lastMs = -1;
var lastRandom = 0n;
var randomBits = () => {
  let value = 0n;
  for (const byte of randomBytes(10)) value = value << 8n | BigInt(byte);
  return value;
};
var render2 = (ms, random) => {
  let value = BigInt(ms) << 80n | random;
  let out = "";
  for (let i = 0; i < 26; i++) {
    out = CROCKFORD[Number(value & 31n)] + out;
    value >>= 5n;
  }
  return out;
};
function generateUlid(options = {}) {
  assertObject(options, "options");
  if (options.timestamp !== void 0) return render2(resolveIdTimestamp(options.timestamp), randomBits());
  const now = resolveIdTimestamp(Date.now());
  if (now > lastMs || lastMs - now > MAX_BACKWARD_DRIFT_MS) {
    const random = randomBits();
    lastMs = now;
    lastRandom = random;
  } else if (lastRandom + 1n < RANDOM_LIMIT) {
    lastRandom++;
  } else {
    if (lastMs >= MAX_ID_TIMESTAMP) {
      throw codedRangeError("ERR_OUT_OF_RANGE", "ULID space for the largest supported timestamp is exhausted");
    }
    const random = randomBits();
    lastMs++;
    lastRandom = random;
  }
  return render2(lastMs, lastRandom);
}
function extractUlidTimestamp(ulid) {
  assertText2(ulid, "ulid");
  if (ulid.length !== 26 || !ULID_RE.test(ulid)) {
    throw codedTypeError("ERR_INVALID_FORMAT", "ulid must be a 26-character Crockford Base32 ULID");
  }
  let ms = 0;
  for (let i = 0; i < 10; i++) ms = ms * 32 + CROCKFORD.indexOf(ulid[i].toUpperCase());
  return ms;
}

// src/modules/crypto/address.ts
var HEX_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
var ASCII_RE = /^[\x20-\x7e]*$/;
function isHexAddress(value) {
  return typeof value === "string" && value.length === 42 && HEX_ADDRESS_RE.test(value);
}
function shortenAddress(address, options = {}) {
  if (typeof address !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `address must be a string, received ${describeValue(address)}`);
  }
  assertObject(options, "options");
  const prefix = resolveIntegerOption(options.prefixLength, "options.prefixLength", 6, 0, 256);
  const suffix = resolveIntegerOption(options.suffixLength, "options.suffixLength", 4, 0, 256);
  const ellipsis = options.ellipsis === void 0 ? "\u2026" : options.ellipsis;
  if (typeof ellipsis !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.ellipsis must be a string, received ${describeValue(ellipsis)}`);
  }
  if (ellipsis.length > 16) throw codedRangeError("ERR_OUT_OF_RANGE", "options.ellipsis must be at most 16 UTF-16 units long");
  const split = (text) => ASCII_RE.test(text) ? text.split("") : splitGraphemes(text);
  const characters = split(address);
  if (characters.length <= prefix + suffix + split(ellipsis).length) return address;
  return characters.slice(0, prefix).join("") + ellipsis + characters.slice(characters.length - suffix).join("");
}

// src/modules/crypto/jwt-claims.ts
var own = (record, key) => Object.prototype.hasOwnProperty.call(record, key) ? record[key] : void 0;
function resolveNow(now) {
  if (now === void 0) return Math.floor(Date.now() / 1e3);
  return assertSeconds(now, "options.now");
}
function assertSeconds(value, name) {
  if (typeof value !== "number") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a number of seconds, received a value of type ${typeof value}`);
  }
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be a finite, non-negative number of seconds`);
  }
  return value;
}
function hasValidClaimTypes(payload) {
  const claim = (name) => own(payload, name);
  for (const name of ["iss", "sub", "jti"]) {
    if (claim(name) !== void 0 && typeof claim(name) !== "string") return false;
  }
  for (const name of ["exp", "nbf", "iat"]) {
    if (claim(name) !== void 0 && !Number.isFinite(claim(name))) return false;
  }
  const aud = claim("aud");
  if (aud !== void 0 && typeof aud !== "string") {
    if (!Array.isArray(aud) || aud.length === 0 || !aud.every((value) => typeof value === "string")) return false;
  }
  const exp = claim("exp");
  const nbf = claim("nbf");
  return exp === void 0 || nbf === void 0 || nbf < exp;
}
var expected = (options, key) => {
  if (!(key in options)) return void 0;
  const value = options[key];
  if (typeof value !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.${key} must be a string when present, received a value of type ${typeof value}`);
  }
  if (value === "") throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.${key} must not be empty`);
  return value;
};
var stringList = (value, name) => {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an array of strings when present`);
  }
  if (value.length === 0 || value.length > 100 || value.includes("")) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name} must have 1 to 100 non-empty entries`);
  }
  return [...value];
};
function resolveClaimPolicy(options) {
  const audience = options.audience;
  if ("maxAgeSec" in options && options.maxAgeSec === void 0) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "options.maxAgeSec must be a number when present");
  }
  return {
    issuer: expected(options, "issuer"),
    audience: "audience" in options ? stringList(typeof audience === "string" ? [audience] : audience, "options.audience") : void 0,
    subject: expected(options, "subject"),
    required: "requiredClaims" in options ? stringList(options.requiredClaims, "options.requiredClaims") : [],
    maxAge: options.maxAgeSec === void 0 ? void 0 : assertSeconds(options.maxAgeSec, "options.maxAgeSec"),
    tolerance: resolveIntegerOption(options.clockToleranceSec, "options.clockToleranceSec", 0, 0, 300),
    now: resolveNow(options.now)
  };
}
function findClaimFailure(payload, policy) {
  if (!hasValidClaimTypes(payload)) return "invalid_claims";
  const { issuer, audience, subject, maxAge, tolerance, now } = policy;
  const required = [...policy.required];
  if (issuer !== void 0) required.push("iss");
  if (audience !== void 0) required.push("aud");
  if (subject !== void 0) required.push("sub");
  if (maxAge !== void 0) required.push("iat");
  if (required.some((name) => own(payload, name) === void 0)) return "missing_claim";
  const exp = own(payload, "exp");
  const nbf = own(payload, "nbf");
  const iat = own(payload, "iat");
  if (exp !== void 0 && now >= exp + tolerance) return "expired";
  if (nbf !== void 0 && now < nbf - tolerance) return "not_active";
  if (iat !== void 0 && iat > now + tolerance) return "invalid_claims";
  if (maxAge !== void 0 && now - iat > maxAge + tolerance) return "max_age_exceeded";
  if (issuer !== void 0 && own(payload, "iss") !== issuer) return "issuer_mismatch";
  if (audience !== void 0) {
    const aud = own(payload, "aud");
    const actual = typeof aud === "string" ? [aud] : aud;
    if (!actual.some((value) => audience.includes(value))) return "audience_mismatch";
  }
  if (subject !== void 0 && own(payload, "sub") !== subject) return "subject_mismatch";
  return void 0;
}

// src/modules/crypto/jwt-json.ts
var MAX_DEPTH = 32;
var MAX_MEMBERS = 1e3;
var hasSafeStructure = (text) => {
  const stack = [];
  let expectKey = false;
  let members = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      const start = i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      if (!expectKey) continue;
      expectKey = false;
      const keys = stack[stack.length - 1];
      const key = JSON.parse(text.slice(start, i + 1));
      if (!keys || keys.has(key) || ++members > MAX_MEMBERS) return false;
      keys.add(key);
    } else if (char === "{" || char === "[") {
      if (stack.length >= MAX_DEPTH) return false;
      stack.push(char === "{" ? /* @__PURE__ */ new Set() : null);
      expectKey = char === "{";
    } else if (char === "}" || char === "]") {
      stack.pop();
      expectKey = false;
    } else if (char === ",") {
      expectKey = Boolean(stack[stack.length - 1]);
      if (!expectKey && ++members > MAX_MEMBERS) return false;
    }
  }
  return true;
};
function parseJsonObject(bytes) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (!hasSafeStructure(text)) return void 0;
    const value = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value : void 0;
  } catch {
    return void 0;
  }
}
var unsupported = (what) => codedTypeError("ERR_INVALID_ARG_TYPE", `payload must contain only JSON values; found ${what}`);
function copyJsonObject(payload) {
  let members = 0;
  const ancestors = /* @__PURE__ */ new Set();
  const copy = (value) => {
    if (value === null || typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw unsupported("a non-finite number");
      return value;
    }
    if (typeof value !== "object") throw unsupported(typeof value);
    if (ancestors.has(value)) throw unsupported("a circular reference");
    if (ancestors.size >= MAX_DEPTH) throw codedRangeError("ERR_OUT_OF_RANGE", `payload must not be nested deeper than ${MAX_DEPTH} levels`);
    const isArray = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (!isArray && prototype !== null && Object.getPrototypeOf(prototype) !== null) throw unsupported("a class instance");
    ancestors.add(value);
    const read = (key) => {
      if (++members > MAX_MEMBERS) throw codedRangeError("ERR_OUT_OF_RANGE", `payload must not have more than ${MAX_MEMBERS} members`);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) throw unsupported("an array hole");
      if (!("value" in descriptor)) throw unsupported("an accessor property");
      return copy(descriptor.value);
    };
    let result;
    if (isArray) {
      const items = [];
      for (let i = 0; i < value.length; i++) items.push(read(i));
      result = items;
    } else {
      const record = /* @__PURE__ */ Object.create(null);
      for (const key of Reflect.ownKeys(value)) {
        if (!Object.prototype.propertyIsEnumerable.call(value, key)) continue;
        if (typeof key === "symbol") throw unsupported("a symbol key");
        record[key] = read(key);
      }
      result = record;
    }
    ancestors.delete(value);
    return result;
  };
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "payload must be a plain object");
  }
  return copy(payload);
}

// src/modules/crypto/jwt.ts
var DEFAULT_MAX_BYTES = 16384;
var MAX_BYTES2 = 65536;
var MIN_SECRET_BYTES = 32;
var REFUSED_HEADERS = ["crit", "b64", "jku", "jwk", "x5u", "x5c"];
var resolveMaxBytes = (value) => resolveIntegerOption(value, "options.maxBytes", DEFAULT_MAX_BYTES, 1, MAX_BYTES2);
var resolveSecret = (secret) => {
  if (typeof secret !== "string" && !(secret instanceof Uint8Array)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "secret must be a string or Uint8Array");
  }
  const bytes = toOwnedBytes(secret, "secret");
  if (bytes.byteLength < MIN_SECRET_BYTES) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `secret must be at least ${MIN_SECRET_BYTES} bytes long for HS256`);
  }
  return bytes;
};
var decodeSegment = (segment) => {
  try {
    return decodeBase64Url(segment);
  } catch {
    return void 0;
  }
};
var readCompact = (token, maxBytes) => {
  if (token.length > maxBytes || utf8ByteLength(token) > maxBytes) return "token_too_large";
  const segments = token.split(".");
  const [headerText, payloadText, signatureText] = segments;
  if (segments.length !== 3 || !headerText || !payloadText) return "malformed";
  const headerBytes = decodeSegment(headerText);
  const payload = decodeSegment(payloadText);
  const signature = decodeSegment(signatureText);
  const header = headerBytes && parseJsonObject(headerBytes);
  if (!header || !payload || !signature) return "malformed";
  if (own(header, "alg") !== "HS256") return "unsupported_algorithm";
  const typ = own(header, "typ");
  const kid = own(header, "kid");
  if (REFUSED_HEADERS.some((name) => own(header, name) !== void 0) || typ !== void 0 && (typeof typ !== "string" || typ.toUpperCase() !== "JWT") || kid !== void 0 && typeof kid !== "string") {
    return "unsupported_header";
  }
  if (signature.length !== 32) return "malformed";
  return {
    header,
    payload,
    signature,
    signingInput: `${headerText}.${payloadText}`
  };
};
async function signJwtHs256(payload, secret, options = {}) {
  assertObject(options, "options");
  const { expiresInSec, notBeforeSec, issuedAt, kid } = options;
  const now = resolveNow(options.now);
  const maxBytes = resolveMaxBytes(options.maxBytes);
  const claims = copyJsonObject(payload);
  const setClaim = (name, value, option2) => {
    if (name in claims) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `${option2} must not be combined with a payload that already has "${name}"`);
    }
    claims[name] = value;
  };
  if (issuedAt === false) {
    if ("iat" in claims) throw codedRangeError("ERR_INVALID_ARG_VALUE", 'options.issuedAt must not be false when the payload has "iat"');
  } else if (issuedAt !== void 0) {
    setClaim("iat", assertSeconds(issuedAt, "options.issuedAt"), "options.issuedAt");
  } else if (!("iat" in claims)) {
    claims["iat"] = now;
  }
  if (notBeforeSec !== void 0) {
    setClaim("nbf", now + resolveIntegerOption(notBeforeSec, "options.notBeforeSec", 0, 0, Number.MAX_SAFE_INTEGER), "options.notBeforeSec");
  }
  if (expiresInSec !== void 0) {
    setClaim("exp", now + resolveIntegerOption(expiresInSec, "options.expiresInSec", 0, 1, Number.MAX_SAFE_INTEGER), "options.expiresInSec");
  }
  if (!hasValidClaimTypes(claims)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "payload must use RFC 7519 types for iss, sub, aud, exp, nbf, iat and jti, with nbf before exp");
  }
  const header = { alg: "HS256", typ: "JWT" };
  if (kid !== void 0) {
    if (typeof kid !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", "options.kid must be a string");
    if (kid.length < 1 || kid.length > 256) throw codedRangeError("ERR_OUT_OF_RANGE", "options.kid must be 1 to 256 UTF-16 units long");
    header.kid = kid;
  }
  const keyBytes = resolveSecret(secret);
  const signingInput = `${encodeBase64Url(JSON.stringify(header))}.${encodeBase64Url(JSON.stringify(claims))}`;
  if (signingInput.length + 44 > maxBytes) {
    keyBytes.fill(0);
    throw codedRangeError("ERR_OUT_OF_RANGE", `payload must fit in a token of at most ${maxBytes} bytes`);
  }
  const key = await importHmacKey(keyBytes, "sign");
  const signature = await getSubtleCrypto().sign("HMAC", key, toOwnedBytes(signingInput, "token"));
  return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
}
async function verifyJwtHs256(token, secret, options = {}) {
  assertObject(options, "options");
  const policy = resolveClaimPolicy(options);
  const maxBytes = resolveMaxBytes(options.maxBytes);
  assertText2(token, "token");
  const keyBytes = resolveSecret(secret);
  const compact2 = readCompact(token, maxBytes);
  if (typeof compact2 === "string") {
    keyBytes.fill(0);
    return { valid: false, reason: compact2 };
  }
  const key = await importHmacKey(keyBytes, "verify");
  const authentic = await getSubtleCrypto().verify(
    "HMAC",
    key,
    toOwnedBytes(compact2.signature, "signature"),
    toOwnedBytes(compact2.signingInput, "token")
  );
  if (!authentic) return { valid: false, reason: "invalid_signature" };
  const payload = parseJsonObject(compact2.payload);
  if (!payload) return { valid: false, reason: "malformed" };
  const reason = findClaimFailure(payload, policy);
  return reason === void 0 ? { valid: true, header: compact2.header, payload } : { valid: false, reason };
}
function decodeJwt(token, options = {}) {
  assertText2(token, "token");
  assertObject(options, "options");
  const maxBytes = resolveMaxBytes(options.maxBytes);
  const compact2 = readCompact(token, maxBytes);
  if (compact2 === "token_too_large") throw codedRangeError("ERR_OUT_OF_RANGE", `token must be at most ${maxBytes} bytes long`);
  const payload = typeof compact2 === "string" ? void 0 : parseJsonObject(compact2.payload);
  if (typeof compact2 === "string" || !payload) {
    throw codedTypeError("ERR_INVALID_FORMAT", `token must be a compact HS256 JWT (${typeof compact2 === "string" ? compact2 : "malformed"})`);
  }
  return { header: compact2.header, payload };
}

// src/modules/function/concurrency-limiter.ts
function assertPositiveConcurrency(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "concurrency must be a positive safe integer");
  }
}
function createConcurrencyLimiter(concurrency) {
  assertPositiveConcurrency(concurrency);
  let active = 0;
  const queue = [];
  const next = () => {
    while (active < concurrency && queue.length > 0) {
      const entry = queue.shift();
      entry?.run();
    }
  };
  const limiter = ((fn, options = {}) => {
    if (typeof fn !== "function") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `fn must be a function, received ${describeValue(fn)}`);
    }
    if (!options || typeof options !== "object") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
    }
    const { signal } = options;
    if (signal?.aborted) return Promise.reject(getAbortError(signal));
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      const cancel = (reason) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };
      const onAbort = () => {
        if (settled) return;
        const index = queue.indexOf(entry);
        if (index >= 0) queue.splice(index, 1);
        cancel(getAbortError(signal));
      };
      const run = () => {
        if (settled) return;
        if (signal?.aborted) {
          onAbort();
          return;
        }
        settled = true;
        cleanup();
        active++;
        let result;
        try {
          result = fn();
        } catch (error2) {
          active--;
          reject(error2);
          next();
          return;
        }
        Promise.resolve(result).then(
          (value) => {
            active--;
            resolve(value);
            next();
          },
          (error2) => {
            active--;
            reject(error2);
            next();
          }
        );
      };
      const entry = { run, cancel };
      if (active < concurrency) {
        run();
      } else {
        signal?.addEventListener("abort", onAbort, { once: true });
        queue.push(entry);
      }
    });
  });
  limiter.clear = (reason) => {
    const count = queue.length;
    if (count === 0) return 0;
    const pending = queue.splice(0, count);
    const error2 = reason !== void 0 ? reason : getAbortError();
    for (let i = 0; i < pending.length; i++) {
      pending[i].cancel(error2);
    }
    return count;
  };
  Object.defineProperties(limiter, {
    activeCount: { get: () => active, enumerable: true },
    pendingCount: { get: () => queue.length, enumerable: true }
  });
  return limiter;
}

// src/modules/function/concurrent.ts
function assertItemsAndCallback(items, callback, name) {
  if (!Array.isArray(items)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `items must be an array, received ${describeValue(items)}`);
  }
  if (typeof callback !== "function") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a function, received ${describeValue(callback)}`);
  }
}
function positiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be a positive safe integer`);
  }
}
function schedule(length, task, options, settled) {
  assertObject(options, "options");
  positiveInteger(options.concurrency, "concurrency");
  return new Promise((resolve, reject) => {
    const { signal, concurrency } = options;
    const results = new Array(length);
    let next = 0;
    let active = 0;
    let completed = 0;
    let stopped = false;
    const cleanup = () => signal?.removeEventListener("abort", abort);
    const fail = (reason) => {
      if (stopped) return;
      stopped = true;
      cleanup();
      reject(reason);
    };
    const abort = () => fail(signal?.reason);
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    const launch = () => {
      if (stopped) return;
      if (completed === length) {
        stopped = true;
        cleanup();
        resolve(results);
        return;
      }
      while (!stopped && active < concurrency && next < length) {
        const index = next++;
        active++;
        let value;
        try {
          value = task(index);
        } catch (reason) {
          active--;
          if (!settled) {
            fail(reason);
            return;
          }
          results[index] = { status: "rejected", reason };
          completed++;
          continue;
        }
        Promise.resolve(value).then(
          (result) => {
            if (stopped) return;
            results[index] = settled ? { status: "fulfilled", value: result } : result;
            active--;
            completed++;
            launch();
          },
          (reason) => {
            if (stopped) return;
            if (!settled) {
              fail(reason);
              return;
            }
            results[index] = { status: "rejected", reason };
            active--;
            completed++;
            launch();
          }
        );
      }
      if (!stopped && completed === length) launch();
    };
    launch();
  });
}
function mapConcurrent(items, mapper, options) {
  assertItemsAndCallback(items, mapper, "mapper");
  return schedule(items.length, (i) => mapper(items[i], i), options, false);
}
function mapSettledConcurrent(items, mapper, options) {
  assertItemsAndCallback(items, mapper, "mapper");
  return schedule(items.length, (i) => mapper(items[i], i), options, true);
}
function batchAsync(items, processor, options) {
  assertItemsAndCallback(items, processor, "processor");
  assertObject(options, "options");
  const { batchSize } = options;
  positiveInteger(batchSize, "batchSize");
  const concurrentOpts = { concurrency: options.concurrency ?? 1 };
  if (options.signal !== void 0) concurrentOpts.signal = options.signal;
  return schedule(
    Math.ceil(items.length / batchSize),
    (i) => {
      const start = i * batchSize;
      return processor(items.slice(start, start + batchSize));
    },
    concurrentOpts,
    false
  );
}

// src/modules/function/dedupe.ts
var NO_ARG_KEY = /* @__PURE__ */ Symbol("precisekit.noArgKey");
function dedupeAsync(fn, options = {}) {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { key: keyFn } = options;
  if (keyFn !== void 0) assertFunction(keyFn, "options.key");
  const inFlight = /* @__PURE__ */ new Map();
  const wrapped = function(...args) {
    const key = keyFn ? keyFn(...args) : args.length > 0 ? args[0] : NO_ARG_KEY;
    const existing = inFlight.get(key);
    if (existing !== void 0) return existing;
    const promise = Promise.resolve().then(() => fn.apply(this, args));
    inFlight.set(key, promise);
    const cleanup = () => {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    };
    promise.then(cleanup, cleanup);
    return promise;
  };
  Object.defineProperty(wrapped, "inFlightCount", {
    get: () => inFlight.size,
    enumerable: true
  });
  wrapped.clear = () => inFlight.clear();
  return wrapped;
}
function memoizeAsync(fn, options = {}) {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { resolver, maxSize = Infinity, ttlMs = Infinity } = options;
  if (resolver !== void 0) assertFunction(resolver, "options.resolver");
  if (maxSize !== Infinity && (!Number.isInteger(maxSize) || maxSize < 1)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxSize must be a positive integer, received ${describeValue(maxSize)}`);
  }
  if (ttlMs !== Infinity) {
    assertFiniteNumber(ttlMs, "options.ttlMs");
    if (ttlMs <= 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.ttlMs must be greater than 0, received ${describeValue(ttlMs)}`);
    }
  }
  const cache = /* @__PURE__ */ new Map();
  const wrapped = function(...args) {
    const key = resolver ? resolver(...args) : args.length > 0 ? args[0] : NO_ARG_KEY;
    const now = Date.now();
    const existing = cache.get(key);
    if (existing !== void 0) {
      if (now < existing.expiresAt) {
        cache.delete(key);
        cache.set(key, existing);
        return existing.promise;
      }
      cache.delete(key);
    }
    const promise = Promise.resolve().then(() => fn.apply(this, args));
    const expiresAt = ttlMs === Infinity ? Infinity : now + ttlMs;
    const entry = { promise, expiresAt };
    cache.set(key, entry);
    if (cache.size > maxSize) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
    promise.then(void 0, () => {
      if (cache.get(key) === entry) cache.delete(key);
    });
    return promise;
  };
  Object.defineProperty(wrapped, "size", {
    get: () => cache.size,
    enumerable: true
  });
  wrapped.delete = (key) => cache.delete(key);
  wrapped.clear = () => cache.clear();
  return wrapped;
}

// src/modules/function/rate-limiter.ts
function createRateLimiter(options) {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { limit, windowMs, maxQueue } = options;
  assertInteger(limit, "options.limit");
  if (limit < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.limit must be a positive integer, received ${describeValue(limit)}`);
  }
  assertFiniteNumber(windowMs, "options.windowMs");
  if (windowMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.windowMs must be greater than 0, received ${describeValue(windowMs)}`);
  }
  if (maxQueue !== void 0) {
    assertInteger(maxQueue, "options.maxQueue");
    if (maxQueue < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxQueue must be a non-negative integer, received ${describeValue(maxQueue)}`);
    }
  }
  const timestamps = [];
  let tsHead = 0;
  const queue = [];
  let qHead = 0;
  let timer;
  const activeInWindow = () => timestamps.length - tsHead;
  const pendingInQueue = () => queue.length - qHead;
  const prune = (now) => {
    const cutoff = now - windowMs;
    while (tsHead < timestamps.length && timestamps[tsHead] <= cutoff) {
      tsHead++;
    }
    if (tsHead === timestamps.length && tsHead > 0) {
      timestamps.length = 0;
      tsHead = 0;
    } else if (tsHead >= 64 && tsHead * 2 >= timestamps.length) {
      timestamps.splice(0, tsHead);
      tsHead = 0;
    }
  };
  const compactQueue = () => {
    if (qHead >= 64 && qHead * 2 >= queue.length) {
      queue.splice(0, qHead);
      qHead = 0;
    } else if (qHead === queue.length && qHead > 0) {
      queue.length = 0;
      qHead = 0;
    }
  };
  const clearTimer = () => {
    if (timer !== void 0) {
      clearTimeout(timer);
      timer = void 0;
    }
  };
  const schedule2 = () => {
    if (pendingInQueue() === 0) {
      compactQueue();
      clearTimer();
      return;
    }
    const now = Date.now();
    prune(now);
    while (pendingInQueue() > 0 && activeInWindow() < limit) {
      const nextTask = queue[qHead];
      queue[qHead] = void 0;
      qHead++;
      nextTask.run();
    }
    compactQueue();
    if (pendingInQueue() === 0) {
      clearTimer();
      return;
    }
    if (timer === void 0) {
      const waitMs = Math.min(Math.max(0, timestamps[tsHead] + windowMs - Date.now()), MAX_TIMER_DELAY);
      timer = setTimeout(() => {
        timer = void 0;
        schedule2();
      }, waitMs);
    }
  };
  const limiter = ((fn, callOptions = {}) => {
    assertFunction(fn, "fn");
    if (!callOptions || typeof callOptions !== "object") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(callOptions)}`);
    }
    const { signal } = callOptions;
    const invoke = () => {
      if (signal?.aborted) throw getAbortError(signal);
      return fn();
    };
    if (signal?.aborted) return Promise.reject(getAbortError(signal));
    const now = Date.now();
    prune(now);
    if (pendingInQueue() === 0 && activeInWindow() < limit) {
      timestamps.push(now);
      return Promise.resolve().then(invoke);
    }
    if (maxQueue !== void 0 && pendingInQueue() >= maxQueue) {
      return Promise.reject(
        codedRangeError("ERR_OUT_OF_RANGE", `maxQueue limit (${maxQueue}) exceeded`)
      );
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      const cancel = (reason) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };
      const onAbort = () => {
        if (settled) return;
        const idx = queue.indexOf(entry, qHead);
        if (idx >= qHead) queue.splice(idx, 1);
        compactQueue();
        if (pendingInQueue() === 0) clearTimer();
        cancel(getAbortError(signal));
      };
      const run = () => {
        if (settled) return;
        if (signal?.aborted) {
          onAbort();
          return;
        }
        settled = true;
        cleanup();
        timestamps.push(Date.now());
        Promise.resolve().then(invoke).then(resolve, reject);
      };
      const entry = { run, cancel };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.push(entry);
      schedule2();
    });
  });
  limiter.clear = (reason) => {
    const count = pendingInQueue();
    if (count === 0) {
      clearTimer();
      return 0;
    }
    const pending = queue.slice(qHead);
    queue.length = 0;
    qHead = 0;
    clearTimer();
    const error2 = reason !== void 0 ? reason : getAbortError();
    for (let i = 0; i < pending.length; i++) {
      pending[i]?.cancel(error2);
    }
    return count;
  };
  Object.defineProperties(limiter, {
    pendingCount: { get: () => pendingInQueue(), enumerable: true },
    remainingCount: {
      get: () => {
        prune(Date.now());
        return Math.max(0, limit - activeInWindow());
      },
      enumerable: true
    }
  });
  return limiter;
}

// src/modules/function/polling.ts
var createTimeoutError = (message) => {
  const error2 = new Error(message);
  error2.name = "TimeoutError";
  error2.code = "ERR_TIMEOUT";
  return error2;
};
async function pollUntil(fn, options = {}) {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const {
    validate = (value) => Boolean(value),
    intervalMs = 100,
    timeoutMs,
    maxAttempts,
    signal
  } = options;
  assertFunction(validate, "options.validate");
  if (typeof intervalMs !== "function") {
    assertFiniteNumber(intervalMs, "options.intervalMs");
    if (intervalMs < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.intervalMs must be non-negative, received ${describeValue(intervalMs)}`);
    }
  }
  if (timeoutMs !== void 0) {
    assertFiniteNumber(timeoutMs, "options.timeoutMs");
    if (timeoutMs <= 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.timeoutMs must be greater than 0, received ${describeValue(timeoutMs)}`);
    }
  }
  if (maxAttempts !== void 0) {
    assertInteger(maxAttempts, "options.maxAttempts");
    if (maxAttempts < 1) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxAttempts must be a positive integer, received ${describeValue(maxAttempts)}`);
    }
  }
  const deadline = timeoutMs !== void 0 ? Date.now() + timeoutMs : Infinity;
  const runAttempt = (context, remaining) => {
    const promise = Promise.resolve().then(() => {
      if (signal?.aborted) throw getAbortError(signal);
      return fn(context);
    });
    if (remaining === Infinity && !signal) return promise;
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        cancel?.();
        signal?.removeEventListener("abort", onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(getAbortError(signal));
      };
      const cancel = remaining === Infinity ? void 0 : startTimer(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(createTimeoutError(`Polling timed out after ${timeoutMs}ms`));
      }, remaining);
      signal?.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(value);
        },
        (error2) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(error2);
        }
      );
    });
  };
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw getAbortError(signal);
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw createTimeoutError(`Polling timed out after ${timeoutMs}ms`);
    }
    const context = signal !== void 0 ? { attempt, signal } : { attempt };
    const result = await runAttempt(context, remaining);
    if (validate(result)) return result;
    if (maxAttempts !== void 0 && attempt + 1 >= maxAttempts) {
      throw codedRangeError(
        "ERR_OUT_OF_RANGE",
        `options.maxAttempts (${maxAttempts}) exceeded before condition was met`
      );
    }
    const rawDelay = typeof intervalMs === "function" ? intervalMs({ attempt }) : intervalMs;
    assertFiniteNumber(rawDelay, "intervalMs");
    if (rawDelay < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `intervalMs must be non-negative, received ${describeValue(rawDelay)}`);
    }
    if (deadline !== Infinity) {
      const remaining2 = deadline - Date.now();
      if (remaining2 <= 0 || rawDelay >= remaining2) {
        if (remaining2 > 0) await wait(remaining2, { signal });
        throw createTimeoutError(`Polling timed out after ${timeoutMs}ms`);
      }
    }
    if (rawDelay > 0) {
      await wait(rawDelay, { signal });
    }
  }
}

// src/modules/function/circuit-breaker.ts
function createCircuitOpenError(message = "Circuit breaker is open") {
  const error2 = new Error(message);
  error2.name = "CircuitOpenError";
  error2.code = "ERR_CIRCUIT_OPEN";
  return error2;
}
function createCircuitBreaker(options = {}) {
  assertObject(options, "options");
  const {
    failureThreshold = 5,
    resetTimeoutMs = 3e4,
    successThreshold = 1,
    halfOpenMaxCalls = 1,
    shouldRecordFailure = (error2) => !isAbortError(error2),
    onStateChange,
    now = Date.now
  } = options;
  assertInteger(failureThreshold, "options.failureThreshold");
  if (failureThreshold < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.failureThreshold must be a positive integer, received ${describeValue(failureThreshold)}`);
  }
  assertFiniteNumber(resetTimeoutMs, "options.resetTimeoutMs");
  if (resetTimeoutMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.resetTimeoutMs must be greater than 0, received ${describeValue(resetTimeoutMs)}`);
  }
  assertInteger(successThreshold, "options.successThreshold");
  if (successThreshold < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.successThreshold must be a positive integer, received ${describeValue(successThreshold)}`);
  }
  assertInteger(halfOpenMaxCalls, "options.halfOpenMaxCalls");
  if (halfOpenMaxCalls < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.halfOpenMaxCalls must be a positive integer, received ${describeValue(halfOpenMaxCalls)}`);
  }
  assertFunction(shouldRecordFailure, "options.shouldRecordFailure");
  if (onStateChange !== void 0) assertFunction(onStateChange, "options.onStateChange");
  assertFunction(now, "options.now");
  let state = "closed";
  let failureCount = 0;
  let successCount = 0;
  let nextAttemptAt = null;
  let halfOpenInFlight = 0;
  let epoch = 0;
  const readNow = () => {
    const ts = now();
    assertFiniteNumber(ts, "options.now()");
    return ts;
  };
  const transition = (to, timestamp) => {
    if (state === to) return;
    const from = state;
    state = to;
    onStateChange?.({ from, to, timestamp });
  };
  const syncCooldown = (timestamp) => {
    if (state === "open" && nextAttemptAt !== null && timestamp >= nextAttemptAt) {
      nextAttemptAt = null;
      successCount = 0;
      halfOpenInFlight = 0;
      transition("half-open", timestamp);
    }
  };
  const openCircuit = (timestamp) => {
    epoch++;
    nextAttemptAt = timestamp + resetTimeoutMs;
    successCount = 0;
    halfOpenInFlight = 0;
    transition("open", timestamp);
  };
  const closeCircuit = (timestamp) => {
    epoch++;
    failureCount = 0;
    successCount = 0;
    nextAttemptAt = null;
    halfOpenInFlight = 0;
    transition("closed", timestamp);
  };
  const execute = (async (fn, callOptions = {}) => {
    assertFunction(fn, "fn");
    if (!callOptions || typeof callOptions !== "object" || Array.isArray(callOptions)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(callOptions)}`);
    }
    const { signal } = callOptions;
    if (signal?.aborted) {
      throw getAbortError(signal);
    }
    const startTs = readNow();
    syncCooldown(startTs);
    if (state === "open") {
      throw createCircuitOpenError();
    }
    const isHalfOpenProbe = state === "half-open";
    if (isHalfOpenProbe) {
      if (halfOpenInFlight >= halfOpenMaxCalls) {
        throw createCircuitOpenError("Circuit breaker half-open probe limit reached");
      }
      halfOpenInFlight++;
    }
    const callEpoch = epoch;
    try {
      const value = await Promise.resolve().then(() => fn());
      if (callEpoch === epoch) {
        if (isHalfOpenProbe) {
          halfOpenInFlight = Math.max(0, halfOpenInFlight - 1);
          successCount++;
          if (successCount >= successThreshold) {
            closeCircuit(readNow());
          }
        } else if (state === "closed") {
          failureCount = 0;
        }
      }
      return value;
    } catch (error2) {
      if (callEpoch === epoch) {
        if (isHalfOpenProbe) {
          halfOpenInFlight = Math.max(0, halfOpenInFlight - 1);
        }
        if (shouldRecordFailure(error2)) {
          failureCount++;
          if (isHalfOpenProbe || failureCount >= failureThreshold) {
            openCircuit(readNow());
          }
        }
      }
      throw error2;
    }
  });
  Object.defineProperty(execute, "state", {
    get: () => {
      syncCooldown(readNow());
      return state;
    },
    enumerable: true
  });
  Object.defineProperty(execute, "failureCount", {
    get: () => failureCount,
    enumerable: true
  });
  execute.getSnapshot = () => {
    syncCooldown(readNow());
    return Object.freeze({ state, failureCount, successCount, nextAttemptAt });
  };
  execute.reset = () => {
    closeCircuit(readNow());
  };
  execute.trip = () => {
    openCircuit(readNow());
  };
  return execute;
}

// src/modules/function/fallback.ts
async function withFallback(fn, fallback, options = {}) {
  assertFunction(fn, "fn");
  assertObject(options, "options");
  const {
    shouldFallback = (error2) => !isAbortError(error2),
    onFallback
  } = options;
  assertFunction(shouldFallback, "options.shouldFallback");
  if (onFallback !== void 0) assertFunction(onFallback, "options.onFallback");
  try {
    return await Promise.resolve().then(() => fn());
  } catch (error2) {
    if (!shouldFallback(error2)) throw error2;
    onFallback?.(error2);
    return typeof fallback === "function" ? await Promise.resolve().then(() => fallback(error2)) : fallback;
  }
}

// src/modules/function/stream-internal.ts
function getAsyncOrSyncIterator(source) {
  if (source === null || typeof source !== "object" && typeof source !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `source must be an Iterable or AsyncIterable, received ${describeValue(source)}`);
  }
  const asyncMethod = source[Symbol.asyncIterator];
  if (typeof asyncMethod === "function") return asyncMethod.call(source);
  const syncMethod = source[Symbol.iterator];
  if (typeof syncMethod === "function") return syncMethod.call(source);
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `source must be an Iterable or AsyncIterable, received ${describeValue(source)}`);
}
var validateStreamSignal = assertAbortSignal;
function isPromiseLike2(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}
function createIteratorCloser(iterator) {
  let returnCalled = false;
  return {
    async close(detach) {
      if (returnCalled) return;
      returnCalled = true;
      try {
        const close = iterator.return;
        if (typeof close !== "function") return;
        const result = close.call(iterator);
        if (detach) void Promise.resolve(result).catch(() => {
        });
        else await result;
      } catch {
      }
    }
  };
}

// src/modules/function/stream-map.ts
function mapAsyncIterable(source, mapper, options = {}) {
  const iterator = getAsyncOrSyncIterator(source);
  assertFunction(mapper, "mapper");
  assertObject(options, "options");
  const { concurrency = 1, ordered = true } = options;
  assertInteger(concurrency, "options.concurrency");
  if (concurrency < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.concurrency must be a positive integer, received ${describeValue(concurrency)}`);
  }
  assertBoolean(ordered, "options.ordered");
  const signal = validateStreamSignal(options.signal);
  const closer = createIteratorCloser(iterator);
  return (async function* () {
    if (signal?.aborted) {
      await closer.close(false);
      throw getAbortError(signal);
    }
    let sourceDone = false;
    let closed = false;
    let pulling = false;
    let pullPending = false;
    let nextInputIndex = 0;
    let nextYieldIndex = 0;
    let inFlight = 0;
    let fatalError;
    const orderedBuffer = /* @__PURE__ */ new Map();
    const unorderedQueue = [];
    let notifyWaiter;
    const wake = () => {
      const fn = notifyWaiter;
      notifyWaiter = void 0;
      fn?.();
    };
    const waitForEvent = () => new Promise((resolve) => {
      notifyWaiter = resolve;
    });
    const onAbort = () => {
      if (fatalError === void 0) fatalError = { value: getAbortError(signal) };
      wake();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const pump = () => {
      if (closed || pulling || sourceDone || fatalError !== void 0) return;
      if (inFlight + orderedBuffer.size + unorderedQueue.length >= concurrency) return;
      pulling = true;
      void (async () => {
        try {
          while (!closed && !sourceDone && fatalError === void 0 && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency) {
            const rawNext = iterator.next();
            let step;
            if (isPromiseLike2(rawNext)) {
              pullPending = true;
              try {
                step = await rawNext;
              } finally {
                pullPending = false;
              }
            } else {
              step = rawNext;
            }
            if (closed || fatalError !== void 0) break;
            if (step.done) {
              sourceDone = true;
              wake();
              break;
            }
            const idx = nextInputIndex++;
            inFlight++;
            void Promise.resolve().then(async () => {
              try {
                if (closed || fatalError !== void 0 || signal?.aborted) return;
                const value = step.value;
                if (signal?.aborted) return;
                const result = await mapper(value, idx);
                if (!closed && fatalError === void 0) {
                  if (ordered) orderedBuffer.set(idx, result);
                  else unorderedQueue.push(result);
                }
              } catch (err) {
                if (!closed && fatalError === void 0) fatalError = { value: err };
              } finally {
                inFlight--;
                wake();
              }
            });
          }
        } catch (err) {
          if (!closed && fatalError === void 0) fatalError = { value: err };
          wake();
        } finally {
          pulling = false;
          if (!closed && !sourceDone && fatalError === void 0 && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency) {
            pump();
          }
        }
      })();
    };
    try {
      while (true) {
        if (signal?.aborted) onAbort();
        pump();
        if (fatalError !== void 0) throw fatalError.value;
        if (ordered && orderedBuffer.has(nextYieldIndex)) {
          const val = orderedBuffer.get(nextYieldIndex);
          orderedBuffer.delete(nextYieldIndex);
          nextYieldIndex++;
          yield val;
          continue;
        }
        if (!ordered && unorderedQueue.length > 0) {
          yield unorderedQueue.shift();
          continue;
        }
        if (sourceDone && inFlight === 0 && !pulling) {
          break;
        }
        await waitForEvent();
      }
    } finally {
      closed = true;
      signal?.removeEventListener("abort", onAbort);
      if (!sourceDone) {
        await closer.close(pullPending || Boolean(signal?.aborted));
      }
    }
  })();
}

// src/modules/function/stream-batch.ts
function batchAsyncIterable(source, options) {
  const iterator = getAsyncOrSyncIterator(source);
  assertObject(options, "options");
  const { batchSize } = options;
  assertInteger(batchSize, "options.batchSize");
  if (batchSize < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.batchSize must be a positive integer, received ${describeValue(batchSize)}`);
  }
  const signal = validateStreamSignal(options.signal);
  const closer = createIteratorCloser(iterator);
  return (async function* () {
    if (signal?.aborted) {
      await closer.close(false);
      throw getAbortError(signal);
    }
    let done = false;
    let pullPending = false;
    let batch = [];
    let abortReject;
    const onAbort = () => {
      abortReject?.(getAbortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      while (true) {
        if (signal?.aborted) throw getAbortError(signal);
        const rawNext = iterator.next();
        let step;
        if (isPromiseLike2(rawNext)) {
          pullPending = true;
          const trackedNext = Promise.resolve(rawNext).finally(() => {
            pullPending = false;
          });
          if (signal) {
            const cancelled = new Promise((_, reject) => {
              abortReject = reject;
              if (signal.aborted) onAbort();
            });
            step = await Promise.race([trackedNext, cancelled]);
            abortReject = void 0;
          } else {
            step = await trackedNext;
          }
        } else {
          step = rawNext;
        }
        if (signal?.aborted) throw getAbortError(signal);
        const finished = step.done;
        if (finished) {
          if (signal?.aborted) throw getAbortError(signal);
          done = true;
          break;
        }
        batch.push(step.value);
        if (signal?.aborted) throw getAbortError(signal);
        if (batch.length >= batchSize) {
          const ready = batch;
          batch = [];
          yield ready;
        }
      }
      if (batch.length > 0) {
        const finalBatch = batch;
        batch = [];
        yield finalBatch;
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
      if (!done) {
        await closer.close(pullPending || Boolean(signal?.aborted));
      }
    }
  })();
}

// src/modules/function/token-bucket.ts
function createTokenBucket(options) {
  assertObject(options, "options");
  const {
    capacity,
    refillTokens,
    refillIntervalMs,
    initialTokens = capacity,
    maxQueue = Infinity,
    now = Date.now
  } = options;
  assertFiniteNumber(capacity, "options.capacity");
  if (capacity <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.capacity must be greater than 0, received ${describeValue(capacity)}`);
  }
  assertFiniteNumber(refillTokens, "options.refillTokens");
  if (refillTokens <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.refillTokens must be greater than 0, received ${describeValue(refillTokens)}`);
  }
  assertFiniteNumber(refillIntervalMs, "options.refillIntervalMs");
  if (refillIntervalMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.refillIntervalMs must be greater than 0, received ${describeValue(refillIntervalMs)}`);
  }
  assertFiniteNumber(initialTokens, "options.initialTokens");
  if (initialTokens < 0 || initialTokens > capacity) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.initialTokens must be between 0 and options.capacity, received ${describeValue(initialTokens)}`);
  }
  if (maxQueue !== Infinity) {
    assertInteger(maxQueue, "options.maxQueue");
    if (maxQueue < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxQueue must be a non-negative integer, received ${describeValue(maxQueue)}`);
    }
  }
  assertFunction(now, "options.now");
  const readNow = () => {
    const ts = now();
    assertFiniteNumber(ts, "options.now()");
    return ts;
  };
  let tokens = initialTokens;
  let lastRefillAt = readNow();
  let timer;
  const queue = [];
  let qHead = 0;
  const pendingInQueue = () => queue.length - qHead;
  const refill = () => {
    const current = readNow();
    const elapsed = current - lastRefillAt;
    if (elapsed > 0) {
      tokens = Math.min(capacity, tokens + elapsed / refillIntervalMs * refillTokens);
      lastRefillAt = current;
    }
  };
  const clearTimer = () => {
    if (timer !== void 0) {
      clearTimeout(timer);
      timer = void 0;
    }
  };
  const validateCost = (cost) => {
    const value = cost === void 0 ? 1 : cost;
    assertFiniteNumber(value, "cost");
    const num = value;
    if (num <= 0 || num > capacity) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `cost must be greater than 0 and at most capacity (${capacity}), received ${describeValue(num)}`);
    }
    return num;
  };
  const schedule2 = () => {
    clearTimer();
    refill();
    while (qHead < queue.length) {
      const nextEntry = queue[qHead];
      if (tokens + 1e-12 < nextEntry.cost) break;
      tokens = Math.max(0, tokens - nextEntry.cost);
      qHead++;
      if (qHead === queue.length) {
        queue.length = 0;
        qHead = 0;
      } else if (qHead > 64 && qHead * 2 >= queue.length) {
        queue.splice(0, qHead);
        qHead = 0;
      }
      nextEntry.run();
    }
    if (qHead < queue.length) {
      const needed = queue[qHead].cost - tokens;
      const waitMs = Math.min(Math.max(1, Math.ceil(needed / refillTokens * refillIntervalMs)), 2147483647);
      timer = setTimeout(() => {
        timer = void 0;
        schedule2();
      }, waitMs);
    }
  };
  const bucket = ((fn, callOptions = {}) => {
    assertFunction(fn, "fn");
    assertObject(callOptions, "options");
    const cost = validateCost(callOptions.cost);
    const signal = assertAbortSignal(callOptions.signal);
    const invoke = () => {
      if (signal?.aborted) throw getAbortError(signal);
      return fn();
    };
    if (signal?.aborted) {
      return Promise.reject(getAbortError(signal));
    }
    refill();
    if (pendingInQueue() === 0 && tokens + 1e-12 >= cost) {
      tokens = Math.max(0, tokens - cost);
      return Promise.resolve().then(invoke);
    }
    if (pendingInQueue() >= maxQueue) {
      return Promise.reject(
        codedRangeError("ERR_OUT_OF_RANGE", `Token bucket queue is full (maxQueue: ${maxQueue})`)
      );
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      const cancel = (reason) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };
      const onAbort = () => {
        if (settled) return;
        const idx = queue.indexOf(entry, qHead);
        if (idx >= 0) {
          queue.splice(idx, 1);
          if (pendingInQueue() === 0) {
            queue.length = 0;
            qHead = 0;
            clearTimer();
          } else {
            schedule2();
          }
        }
        cancel(getAbortError(signal));
      };
      const run = () => {
        if (settled) return;
        if (signal?.aborted) {
          onAbort();
          return;
        }
        settled = true;
        cleanup();
        Promise.resolve().then(invoke).then(resolve, reject);
      };
      const entry = { cost, run, cancel };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.push(entry);
      schedule2();
    });
  });
  bucket.tryAcquire = (cost = 1) => {
    const validCost = validateCost(cost);
    refill();
    if (pendingInQueue() > 0 || tokens + 1e-12 < validCost) return false;
    tokens = Math.max(0, tokens - validCost);
    return true;
  };
  bucket.clear = (reason) => {
    const count = pendingInQueue();
    if (count === 0) {
      clearTimer();
      return 0;
    }
    const pending = queue.slice(qHead);
    queue.length = 0;
    qHead = 0;
    clearTimer();
    const error2 = reason !== void 0 ? reason : getAbortError();
    for (let i = 0; i < pending.length; i++) {
      pending[i]?.cancel(error2);
    }
    return count;
  };
  Object.defineProperties(bucket, {
    availableTokens: {
      get: () => {
        refill();
        return tokens;
      },
      enumerable: true
    },
    pendingCount: {
      get: () => pendingInQueue(),
      enumerable: true
    }
  });
  return bucket;
}

// src/modules/date/iso-duration.ts
var DATE_UNIT_ORDER = ["Y", "M", "W", "D"];
var TIME_UNIT_ORDER = ["H", "M", "S"];
function parseIsoDuration(input) {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string, received ${describeValue(input)}`);
  }
  if (input.length < 2) {
    throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
  }
  let i = 0;
  let sign3 = 1;
  if (input[0] === "-") {
    sign3 = -1;
    i = 1;
  } else if (input[0] === "+") {
    i = 1;
  }
  if (input[i] !== "P") {
    throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
  }
  i++;
  const result = {
    sign: sign3,
    years: 0,
    months: 0,
    weeks: 0,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0
  };
  let inTime = false;
  let lastDateIndex = -1;
  let lastTimeIndex = -1;
  let componentCount = 0;
  let sawFraction = false;
  while (i < input.length) {
    if (input[i] === "T") {
      if (inTime || sawFraction) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
      }
      inTime = true;
      i++;
      if (i >= input.length) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
      }
      continue;
    }
    if (sawFraction) {
      throw codedTypeError("ERR_INVALID_FORMAT", `Only the final ISO 8601 duration unit may be fractional: ${describeValue(input)}`);
    }
    const numStart = i;
    let digitsBefore = 0;
    let digitsAfter = 0;
    let dotSeen = false;
    while (i < input.length) {
      const code = input.charCodeAt(i);
      if (code >= 48 && code <= 57) {
        if (dotSeen) digitsAfter++;
        else digitsBefore++;
        i++;
      } else if ((code === 46 || code === 44) && !dotSeen) {
        dotSeen = true;
        i++;
      } else {
        break;
      }
    }
    if (digitsBefore === 0 || dotSeen && digitsAfter === 0 || i >= input.length) {
      throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
    }
    const rawNum = dotSeen ? input.slice(numStart, i).replace(",", ".") : input.slice(numStart, i);
    const value = Number(rawNum);
    if (!Number.isFinite(value)) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `ISO 8601 duration component out of finite range: ${describeValue(input)}`);
    }
    const unit2 = input[i];
    i++;
    componentCount++;
    if (dotSeen) sawFraction = true;
    if (!inTime) {
      const unitIndex = DATE_UNIT_ORDER.indexOf(unit2);
      if (unitIndex < 0 || unitIndex <= lastDateIndex) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration date unit "${unit2}": ${describeValue(input)}`);
      }
      lastDateIndex = unitIndex;
      if (unit2 === "Y") result.years = value;
      else if (unit2 === "M") result.months = value;
      else if (unit2 === "W") result.weeks = value;
      else result.days = value;
    } else {
      const unitIndex = TIME_UNIT_ORDER.indexOf(unit2);
      if (unitIndex < 0 || unitIndex <= lastTimeIndex) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration time unit "${unit2}": ${describeValue(input)}`);
      }
      lastTimeIndex = unitIndex;
      if (unit2 === "H") result.hours = value;
      else if (unit2 === "M") result.minutes = value;
      else result.seconds = value;
    }
  }
  if (componentCount === 0) {
    throw codedTypeError("ERR_INVALID_FORMAT", `ISO 8601 duration must contain at least one unit: ${describeValue(input)}`);
  }
  return result;
}
var FORMAT_FIELDS = [
  ["years", "Y", false],
  ["months", "M", false],
  ["weeks", "W", false],
  ["days", "D", false],
  ["hours", "H", true],
  ["minutes", "M", true],
  ["seconds", "S", true]
];
function formatIsoDuration(parts) {
  if (!parts || typeof parts !== "object" || Array.isArray(parts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `parts must be an object, received ${describeValue(parts)}`);
  }
  const sign3 = parts.sign ?? 1;
  if (sign3 !== 1 && sign3 !== -1) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `parts.sign must be 1 or -1, received ${describeValue(sign3)}`);
  }
  const nonZero = [];
  for (const [key, unit2, isTime] of FORMAT_FIELDS) {
    const raw = parts[key];
    if (raw === void 0) continue;
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `parts.${key} must be a finite number, received ${describeValue(raw)}`);
    }
    if (raw < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `parts.${key} must be non-negative, received ${describeValue(raw)}`);
    }
    if (raw !== 0) {
      nonZero.push({ value: raw, unit: unit2, isTime, key });
    }
  }
  if (nonZero.length === 0) return "PT0S";
  for (let idx = 0; idx < nonZero.length - 1; idx++) {
    const entry = nonZero[idx];
    if (!Number.isInteger(entry.value)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `Only the final non-zero duration component may be fractional; parts.${entry.key} is ${entry.value}`);
    }
  }
  let datePart = "";
  let timePart = "";
  for (const entry of nonZero) {
    const token = `${entry.value}${entry.unit}`;
    if (entry.isTime) timePart += token;
    else datePart += token;
  }
  const prefix = sign3 === -1 ? "-P" : "P";
  return timePart.length > 0 ? `${prefix}${datePart}T${timePart}` : `${prefix}${datePart}`;
}

// src/modules/date/cron/parser.ts
var MAX_LENGTH = 1024;
var MAX_ITEMS = 256;
var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
var WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
var MONTH_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
var expandMacro = (text) => {
  switch (text.toLowerCase()) {
    case "@yearly":
    case "@annually":
      return "0 0 1 1 *";
    case "@monthly":
      return "0 0 1 * *";
    case "@weekly":
      return "0 0 * * 0";
    case "@daily":
    case "@midnight":
      return "0 0 * * *";
    case "@hourly":
      return "0 * * * *";
    default:
      return void 0;
  }
};
var FIELDS = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day-of-month", min: 1, max: 31 },
  { name: "month", min: 1, max: 12, names: MONTHS },
  { name: "day-of-week", min: 0, max: 7, names: WEEKDAYS }
];
var invalid = (message) => codedTypeError("ERR_INVALID_FORMAT", `Invalid Cron expression: ${message}`);
var parseValue = (text, field) => {
  const index = field.names?.indexOf(text.toUpperCase()) ?? -1;
  const value = index >= 0 ? index + field.min : /^\d{1,2}$/.test(text) ? Number(text) : -1;
  if (value < field.min || value > field.max) {
    throw invalid(`${field.name} has an unsupported value ${describeValue(text)}`);
  }
  return value;
};
var parseItem = (item, field, values) => {
  const [range2 = "", stepText, ...extra] = item.split("/");
  const isWildcard = range2 === "*";
  const bounds = range2.split("-");
  if (extra.length > 0 || bounds.length > 2 || range2 === "") throw invalid(`${field.name} has a malformed item ${describeValue(item)}`);
  let step = 1;
  if (stepText !== void 0) {
    if (!isWildcard && bounds.length !== 2) throw invalid(`${field.name} needs "*" or a range before "/"`);
    step = /^\d{1,2}$/.test(stepText) ? Number(stepText) : 0;
    if (step < 1 || step > field.max) throw invalid(`${field.name} has an unsupported step ${describeValue(stepText)}`);
  }
  const start = isWildcard ? field.min : parseValue(bounds[0], field);
  const end = isWildcard ? field.max === 7 ? 6 : field.max : bounds.length === 2 ? parseValue(bounds[1], field) : start;
  if (start > end) throw invalid(`${field.name} has a reversed range ${describeValue(item)}`);
  for (let value = start; value <= end; value += step) values.add(field.max === 7 ? value % 7 : value);
};
function parseCron(expression) {
  if (typeof expression !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `expression must be a string, received ${describeValue(expression)}`);
  }
  if (expression.length > MAX_LENGTH) throw codedRangeError("ERR_OUT_OF_RANGE", `expression must be at most ${MAX_LENGTH} characters long`);
  const source = expression.trim();
  const text = source.startsWith("@") ? expandMacro(source) : source;
  if (text === void 0) throw invalid(`unsupported macro ${describeValue(source)}`);
  const parts = text.split(/[ \t]+/);
  if (parts.length !== FIELDS.length) throw invalid(`expected 5 fields, received ${text === "" ? 0 : parts.length}`);
  let items = 0;
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parts.map((part, index) => {
    const values = /* @__PURE__ */ new Set();
    const list = part.split(",");
    items += list.length;
    if (items > MAX_ITEMS) throw codedRangeError("ERR_OUT_OF_RANGE", `expression must have at most ${MAX_ITEMS} list items`);
    for (const item of list) parseItem(item, FIELDS[index], values);
    return Object.freeze([...values].sort((a, b) => a - b));
  });
  const dayOfMonthRestricted = !parts[2].startsWith("*");
  const dayOfWeekRestricted = !parts[4].startsWith("*");
  if (!(dayOfMonthRestricted && dayOfWeekRestricted) && !months.some((month) => daysOfMonth[0] <= MONTH_LENGTHS[month - 1])) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "expression must allow at least one existing calendar date");
  }
  return Object.freeze({
    expression: source,
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    dayOfMonthRestricted,
    dayOfWeekRestricted
  });
}
function isValidCron(expression) {
  try {
    parseCron(expression);
    return true;
  } catch {
    return false;
  }
}
function resolveCron(cron) {
  if (typeof cron === "string") return parseCron(cron);
  if (typeof cron !== "object" || cron === null || typeof cron.expression !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `cron must be an expression string or the result of parseCron, received ${describeValue(cron)}`);
  }
  return parseCron(cron.expression);
}

// src/modules/date/cron/calendar.ts
var DAY_MS4 = 864e5;
var civilMidnight = (year, month, day) => utcMsFromParts(year, month, day, 0, 0, 0);
function matchesDay(cron, midnight) {
  const date = new Date(midnight);
  if (!cron.months.includes(date.getUTCMonth() + 1)) return false;
  const inMonth = cron.daysOfMonth.includes(date.getUTCDate());
  const inWeek = cron.daysOfWeek.includes(date.getUTCDay());
  return cron.dayOfMonthRestricted && cron.dayOfWeekRestricted ? inMonth || inWeek : inMonth && inWeek;
}
function resolveInstant(value, name) {
  if (!(value instanceof Date) && typeof value !== "number") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a Date or epoch milliseconds, received ${describeValue(value)}`);
  }
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name} must be a valid date`);
  return time;
}

// src/modules/date/cron/matcher.ts
function matchesCron(cron, date, options = {}) {
  const parsed = resolveCron(cron);
  const instant = resolveInstant(date, "date");
  assertObject(options, "options");
  const { year, month, day, hour, minute } = extractZonedParts(instant, options.timeZone === void 0 ? "UTC" : options.timeZone);
  return parsed.minutes.includes(minute) && parsed.hours.includes(hour) && matchesDay(parsed, civilMidnight(year, month, day));
}

// src/modules/date/cron/search.ts
var MINUTE_MS = 6e4;
var MAX_OFFSET_MS = 576e5;
var MAX_DATE_MS2 = 864e13;
var offsetsAround = (midnight, timeZone, fixed) => {
  if (fixed !== void 0) return [fixed * 1e3];
  const probes = [midnight - MAX_OFFSET_MS, midnight + DAY_MS4 / 2, midnight + DAY_MS4 + MAX_OFFSET_MS];
  const inRange = probes.filter((probe) => Math.abs(probe) <= MAX_DATE_MS2);
  return [...new Set(inRange.map((probe) => getOffsetSeconds(probe, timeZone) * 1e3))];
};
var collectDay = (cron, midnight, offsets, timeZone, fold, out, from, count) => {
  const largest = Math.max(...offsets);
  const smallest = Math.min(...offsets);
  let cutoff = Infinity;
  const initial = out.length;
  for (const hour of cron.hours) {
    if (midnight + (hour * 60 + 59) * MINUTE_MS - smallest <= from) continue;
    for (const minute of cron.minutes) {
      const wall = midnight + (hour * 60 + minute) * MINUTE_MS;
      if (wall - smallest <= from) continue;
      if (wall - largest > cutoff) return;
      if (offsets.length === 1) {
        out.push(wall - largest);
        if (out.length - initial >= count) return;
        continue;
      }
      const instants = offsets.map((offset) => wall - offset).filter((instant, index) => Math.abs(instant) <= MAX_DATE_MS2 && getOffsetSeconds(instant, timeZone) * 1e3 === offsets[index]).sort((a, b) => a - b);
      if (fold === "both") {
        for (const instant of instants) if (instant > from) out.push(instant);
      } else if (instants.length > 0) {
        const chosen = fold === "earlier" ? instants[0] : instants[instants.length - 1];
        if (chosen > from) out.push(chosen);
      }
      if (out.length - initial >= count && cutoff === Infinity) cutoff = wall - smallest;
    }
  }
};
function* matchingDays(cron, midnight, limit) {
  for (let day = midnight; day <= limit; ) {
    const date = new Date(day);
    if (!cron.months.includes(date.getUTCMonth() + 1)) {
      day = civilMidnight(date.getUTCFullYear(), date.getUTCMonth() + 2, 1);
      continue;
    }
    if (matchesDay(cron, day)) yield day;
    day += DAY_MS4;
  }
}
function* occurrences(cron, from, deadline, timeZone, fold, count) {
  const { year, month, day } = extractZonedParts(from, timeZone);
  const fixed = resolveFixedOffsetSeconds(timeZone);
  const start = Math.max(civilMidnight(year, month, day) - DAY_MS4, -MAX_DATE_MS2);
  let pending = [];
  let pendingDay = Number.NaN;
  const flush = () => {
    const ready = pending.filter((time) => time <= deadline).sort((a, b) => a - b);
    pending = [];
    return ready;
  };
  for (const midnight of matchingDays(cron, start, deadline + MAX_OFFSET_MS)) {
    if (midnight - pendingDay !== DAY_MS4) yield* flush();
    const offsets = offsetsAround(midnight, timeZone, fixed);
    collectDay(cron, midnight, offsets, timeZone, fold, pending, from, count);
    pendingDay = midnight;
    if (offsets.length === 1 || pending.length >= count && pending.every((time) => time < midnight + DAY_MS4 - MAX_OFFSET_MS)) yield* flush();
  }
  yield* flush();
}
var search = (cron, count, options) => {
  const parsed = resolveCron(cron);
  assertObject(options, "options");
  const from = options.from === void 0 ? Date.now() : resolveInstant(options.from, "options.from");
  const { timeZone = "UTC", fold = "both", maxYears = 8 } = options;
  if (fold !== "both" && fold !== "earlier" && fold !== "later") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.fold must be "both", "earlier" or "later", received ${describeValue(fold)}`);
  }
  assertInteger(maxYears, "options.maxYears");
  if (maxYears < 1 || maxYears > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxYears must be between 1 and 100, received ${describeValue(maxYears)}`);
  }
  const horizon = new Date(from);
  horizon.setUTCFullYear(horizon.getUTCFullYear() + maxYears);
  const deadline = Number.isNaN(horizon.getTime()) ? MAX_DATE_MS2 : horizon.getTime();
  const found = [];
  for (const time of occurrences(parsed, from, deadline, timeZone, fold, count)) {
    found.push(new Date(time));
    if (found.length === count) return found;
  }
  throw codedRangeError(
    "ERR_OUT_OF_RANGE",
    `Cron search found ${found.length} of ${count} occurrences within ${maxYears} years; later ones may exist, raise options.maxYears`
  );
};
function nextCronDate(cron, options = {}) {
  return search(cron, 1, options)[0];
}
function nextCronOccurrences(cron, count, options = {}) {
  assertInteger(count, "count");
  if (count < 1 || count > 1e4) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `count must be between 1 and 10000, received ${describeValue(count)}`);
  }
  return search(cron, count, options);
}

export { NumericRangeError, NumericTypeError, abs, absMoney, addBusinessDays, addCalendarDays, addCalendarMonths, addCalendarYears, addDays, addMoney, addMonths, addWeeks, addYears, allocateMoney, amortizeLoan, applyDiscount, areIntervalsOverlapping, averageBig, averageValueInArray, basisPointsToRate, batchAsync, batchAsyncIterable, binarySearch, bubbleSort, buildQueryString, calculateTax, camelCase, capitalize, chunk, clamp, clampDate, compact, compactNullish, compareCalendarDates, compareMoney, compareNumbers, compoundInterest, constantTimeEqual, convertMoney, convertTokenUnits, countBy, countWords, countingSort, createArrayNormalizer, createBackoffDelay, createCircuitBreaker, createConcurrencyLimiter, createMoneyHelper, createRateLimiter, createRecordNormalizer, createTokenBucket, debounce, decodeBase32, decodeBase58, decodeBase64Url, decodeHex, decodeJwt, dedupeAsync, deepClone, deepEqual, deepMerge, deleteByPath, diffObjects, difference, differenceInBusinessDays, differenceInCalendarDateDays, differenceInCalendarDays, differenceInCalendarMonths, differenceInDays, differenceInMonths, differenceInYears, divide, drop, eachDayOfInterval, encodeBase32, encodeBase58, encodeBase64Url, encodeHex, endOfDay, endOfDayInTimeZone, endOfISOWeek, endOfMonth, endOfWeek, endOfYear, enumerate, escapeCsvCell, escapeHtml, escapeRegExp, extractUlidTimestamp, extractUuidV7Timestamp, factorial, fibonacci, filterBy, findIndexes, findMax, findMin, first, firstChar, flatten, flattenDeep, flattenObject, formatBytes, formatCompactNumber, formatCsvRow, formatCurrency, formatDate, formatDuration, formatInTimeZone, formatIsoDuration, formatMoney, formatNumber, formatPercent, formatRelativeTime, formatTokenUnits, formatUnit, fromMinorUnits, gcd, generateToken, generateUlid, generateUuidV7, getAbortError, getByPath, getCountryCurrencies, getCurrencyName, getCurrencySymbol, getDayOfYear, getDaysInMonth, getErrorArgument, getErrorCode, getSafeRedirectTarget, getTimeZoneName, getTimeZoneOffset, groupBy, hasByPath, hasDOM, hasErrorCode, heapSort, hmacSha256, insertionSort, internalRateOfReturn, intersection, isAbortError, isAfter, isBefore, isBoolean, isBrowser, isBusinessDay, isClient, isDefined, isEmail, isEmpty, isEqualDate, isFunction, isHexAddress, isLeapYear2 as isLeapYear, isNegativeMoney, isNil, isNode, isNumber, isNumeric, isPlainObject3 as isPlainObject, isPositiveMoney, isPrime, isPromiseLike, isSafeRedirectUrl, isSafeRelativePath, isSameDay, isSameMonth, isSameYear, isServer, isString, isTimeZone, isToday, isTomorrow, isUrl, isUuid, isValidCalendarDate, isValidCron, isValidDate, isValidLuhn, isWebWorker, isWithinInterval, isYesterday, isZeroMoney, kebabCase, keyBy, last, lastChar, lcm, linearSearch, listBusinessDays, lstrip, mapAsyncIterable, mapConcurrent, mapSettledConcurrent, mapValues, maskString, matchesCron, maxBig, maxBy, maxMoney, median, medianBig, memoize, memoizeAsync, mergeObjects, mergeSort, minBig, minBy, minMoney, modulo, multiply, multiplyMoney, negateMoney, netPresentValue, nextBusinessDay, nextCronDate, nextCronOccurrences, normalizeArray, normalizeRecord, normalizeWhitespace, omit, omitBy, once, parseBytes, parseCron, parseCsv, parseDuration, parseISO, parseIsoDuration, parseLocalizedCurrency, parseLocalizedNumber, parseLocalizedPercent, parseQueryString, parseTokenUnits, partition, pascalCase, percentToRate, percentage, percentageChange, percentageOfMoney, pick, pickBy, pollUntil, power, previousBusinessDay, prorateByDays, prorateMoney, quickSort, radixSort, randomInt, range, rateToBasisPoints, rateToPercent, redactSensitiveFields, removeDiacritics, reverseText, round, roundMoney, rstrip, safeJsonParse, safeJsonStringify, safeToBigInt, safeToBoolean, safeToCalendarDate, safeToDecimalString, safeToInteger, safeToNumber, safeToString, sample, sanitizeFilename, sanitizeUrlForLogging, selectionSort, serializeError, setByPath, sha256, shortenAddress, shortenString, shuffle, sign, signJwtHs256, slugify, snakeCase, sort, sortBy, splitMoney, sqrt, startOfDay, startOfDayInTimeZone, startOfISOWeek, startOfMonth, startOfWeek2 as startOfWeek, startOfYear, stringifyCsv, strip, subCalendarDays, subCalendarMonths, subCalendarYears, subDays, subMonths, subWeeks, subYears, subtract, subtractMoney, sumBig, sumBy, sumMoney, sumValueInArray, summary, take, throttle, title, titleCase, toArray, toBoolean, toCalendarDateInTimeZone, toDecimalString, toMinorUnits, toNumber, toString, truncateText, tryAsync, trySync, unescapeHtml, unflattenObject, union, unique, utcToZonedParts, verifyHmacSha256, verifyJwtHs256, wait, withFallback, withRetry, withTimeout, zip, zonedTimeToUtc };
