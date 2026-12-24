import * as asyncApi from "../../entries/async";
import * as errors from "../../entries/errors";
import * as security from "../../entries/security";
import * as crypto from "../../modules/crypto";
import * as money from "../../modules/money";
import * as locale from "../../modules/locale";
import * as timezone from "../../modules/timezone";
import { round } from "../../index";

test("domain error readers agree on a thrown root validation error", () => {
  let caught: unknown;
  try { round(1, -1); } catch (error) { caught = error; }
  expect(caught).toBeInstanceOf(errors.NumericRangeError);
  for (const domain of [errors, asyncApi, security, crypto, money, locale, timezone]) {
    expect(domain.hasErrorCode(caught)).toBe(true);
    expect(domain.getErrorCode(caught)).toBe("ERR_OUT_OF_RANGE");
    expect(domain.getErrorArgument(caught)).toBe("decimals");
  }
  for (const domain of [money, locale]) {
    expect(domain.NumericRangeError).toBe(errors.NumericRangeError);
    expect(domain.NumericTypeError).toBe(errors.NumericTypeError);
  }
  expect(crypto.constantTimeEqual("same", "same")).toBe(true);
});
