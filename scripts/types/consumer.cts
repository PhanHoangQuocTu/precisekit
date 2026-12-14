// CommonJS consumer: the `require` condition must resolve `.d.ts` with the same overloads.
import { summary, toMinorUnits } from "../../dist/index.js";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const expectType = <T extends true>(): T | undefined => undefined;

const n = summary(1, 2);
const b = summary(1n, 2n);
const s = summary("1", "2");
expectType<Equal<typeof n, number>>();
expectType<Equal<typeof b, bigint>>();
expectType<Equal<typeof s, string>>();
expectType<Equal<ReturnType<typeof toMinorUnits>, bigint>>();

// @ts-expect-error an object is not a NumericInput
summary({}, 1);
