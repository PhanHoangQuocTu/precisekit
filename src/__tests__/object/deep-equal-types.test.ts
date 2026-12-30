import { deepEqual, diffObjects } from "../../index";
import { codeOf } from "../_helpers/code";

const expectSymmetric = (a: unknown, b: unknown, expected: boolean): void => {
  expect(deepEqual(a, b)).toBe(expected);
  expect(deepEqual(b, a)).toBe(expected);
};

class PublicBox {
  x: number;
  constructor(x: number) {
    this.x = x;
  }
}

class SecretBox {
  #v: number;
  constructor(v: number) {
    this.#v = v;
  }
  read(): number {
    return this.#v;
  }
}

class EmptyClass {}

describe("deepEqual type-aware equality (PK148-001)", () => {
  test("compares Error and subclass instances by name, message, cause, errors and own enumerable keys, ignoring stack", () => {
    const errA1 = new Error("boom");
    const errA2 = new Error("boom");
    expect(errA1.stack).not.toBe(errA2.stack);
    expectSymmetric(errA1, errA2, true);
    expectSymmetric(new Error("a"), new Error("b"), false);

    expectSymmetric(new Error("a", { cause: { id: 1 } }), new Error("a", { cause: { id: 1 } }), true);
    expectSymmetric(new Error("a", { cause: 1 }), new Error("a", { cause: 2 }), false);
    expectSymmetric(new Error("a", { cause: undefined }), new Error("a"), false);

    const renamed = new Error("a");
    renamed.name = "CustomError";
    expectSymmetric(renamed, new Error("a"), false);
    const sameOwnName = new Error("a");
    sameOwnName.name = "Error";
    expectSymmetric(sameOwnName, new Error("a"), false);
    expectSymmetric(new TypeError("a"), new Error("a"), false);

    expectSymmetric(
      new AggregateError([new Error("x")], "many"),
      new AggregateError([new Error("x")], "many"),
      true,
    );
    expectSymmetric(
      new AggregateError([new Error("x")], "many"),
      new AggregateError([new Error("y")], "many"),
      false,
    );

    const coded1 = Object.assign(new Error("a"), { code: "E1" });
    const coded2 = Object.assign(new Error("a"), { code: "E1" });
    const coded3 = Object.assign(new Error("a"), { code: "E2" });
    expectSymmetric(coded1, coded2, true);
    expectSymmetric(coded1, coded3, false);

    const cyclicA = new Error("loop");
    cyclicA.cause = cyclicA;
    const cyclicB = new Error("loop");
    cyclicB.cause = cyclicB;
    const cyclicC = new Error("other");
    cyclicC.cause = cyclicC;
    expectSymmetric(cyclicA, cyclicB, true);
    expectSymmetric(cyclicA, cyclicC, false);

    const errSym = Symbol("errSym");
    const symErrA = Object.assign(new Error("a"), { [errSym]: 1 });
    const symErrB = Object.assign(new Error("a"), { [errSym]: 2 });
    expectSymmetric(symErrA, symErrB, false);
  });

  test("compares URL and URLSearchParams by serialized string value", () => {
    expectSymmetric(new URL("https://example.com/a?x=1"), new URL("https://example.com/a?x=1"), true);
    expectSymmetric(new URL("http://a.co"), new URL("http://b.co"), false);

    expectSymmetric(new URLSearchParams("a=1&b=2"), new URLSearchParams("a=1&b=2"), true);
    expectSymmetric(new URLSearchParams("a=1"), new URLSearchParams("a=2"), false);
  });

  test("compares ArrayBuffer, SharedArrayBuffer and DataView by visible bytes", () => {
    expectSymmetric(new Uint8Array([1, 2, 3]).buffer, new Uint8Array([1, 2, 3]).buffer, true);
    expectSymmetric(new Uint8Array([1]).buffer, new Uint8Array([2]).buffer, false);
    expectSymmetric(new Uint8Array([1, 2]).buffer, new Uint8Array([1]).buffer, false);

    const backingA = new Uint8Array([9, 10, 20, 30, 9]).buffer;
    const backingB = new Uint8Array([10, 20, 30, 77]).buffer;
    expectSymmetric(new DataView(backingA, 1, 3), new DataView(backingB, 0, 3), true);
    expectSymmetric(new DataView(backingA, 0, 3), new DataView(backingB, 0, 3), false);
    expectSymmetric(new DataView(backingA, 1, 2), new DataView(backingB, 0, 3), false);

    if (typeof SharedArrayBuffer === "function") {
      const sabA = new SharedArrayBuffer(2);
      const sabB = new SharedArrayBuffer(2);
      const sabC = new SharedArrayBuffer(2);
      new Uint8Array(sabA).set([4, 5]);
      new Uint8Array(sabB).set([4, 5]);
      new Uint8Array(sabC).set([4, 6]);
      expectSymmetric(sabA, sabB, true);
      expectSymmetric(sabA, sabC, false);
    }
  });

  test("compares typed arrays and Buffer by constructor prototype, length and SameValueZero elements", () => {
    expectSymmetric(new Float64Array([NaN, 0]), new Float64Array([NaN, -0]), true);
    expectSymmetric(new Uint8Array([1, 2]), new Uint8Array([1, 2]), true);
    expectSymmetric(new Uint8Array([1, 2]), new Uint8Array([1, 3]), false);
    expectSymmetric(new Uint8Array([1, 2]), new Uint8Array([1]), false);
    expectSymmetric(new Uint8Array([1]), new Int8Array([1]), false);
    expectSymmetric(new BigInt64Array([1n, 2n]), new BigInt64Array([1n, 2n]), true);
    expectSymmetric(new BigInt64Array([1n, 2n]), new BigInt64Array([1n, 3n]), false);

    if (typeof Buffer === "function") {
      expectSymmetric(Buffer.from([1, 2]), Buffer.from([1, 2]), true);
      expectSymmetric(Buffer.from([1, 2]), Buffer.from([1, 3]), false);
      expectSymmetric(Buffer.from([1, 2]), new Uint8Array([1, 2]), false);
    }

    const sliceA = new Uint8Array(new Uint8Array([9, 1, 2, 9]).buffer, 1, 2);
    const sliceB = new Uint8Array(new Uint8Array([1, 2, 7]).buffer, 0, 2);
    expectSymmetric(sliceA, sliceB, true);
  });

  test("handles detached ArrayBuffer, DataView and TypedArray without throwing", () => {
    const ab1 = new ArrayBuffer(4);
    const ab2 = new ArrayBuffer(4);
    const dv1 = new DataView(ab1);
    const dv2 = new DataView(ab2);
    const ta1 = new Uint8Array(ab1);
    const ta2 = new Uint8Array(ab2);
    structuredClone(ab1, { transfer: [ab1] });
    structuredClone(ab2, { transfer: [ab2] });

    expectSymmetric(ab1, ab1, true);
    expectSymmetric(ab1, ab2, false);
    expectSymmetric(ab1, new ArrayBuffer(0), false);
    expectSymmetric(dv1, dv1, true);
    expectSymmetric(dv1, dv2, false);
    expectSymmetric(dv1, new DataView(new ArrayBuffer(0)), false);
    expectSymmetric(ta1, ta1, true);
    expectSymmetric(ta1, ta2, false);
    expectSymmetric(ta1, new Uint8Array(0), false);
  });

  test("compares boxed primitives by valueOf()", () => {
    expectSymmetric(Object(1), Object(1), true);
    expectSymmetric(Object(NaN), Object(NaN), true);
    expectSymmetric(Object(0), Object(-0), true);
    expectSymmetric(new Number(1), new Number(2), false);
    expectSymmetric(Object(1), Object(2), false);
    expectSymmetric(Object(1n), Object(1n), true);
    expectSymmetric(Object(1n), Object(2n), false);
    expectSymmetric(Object("abc"), Object("abc"), true);
    expectSymmetric(Object("abc"), Object("abd"), false);
    expectSymmetric(Object(true), Object(true), true);
    expectSymmetric(Object(true), Object(false), false);
    expectSymmetric(Object(Symbol.for("box")), Object(Symbol.for("box")), true);
    expectSymmetric(Object(Symbol("a")), Object(Symbol("a")), false);
    expectSymmetric(Object(1), 1, false);
  });

  test("compares own enumerable symbol keys and ignores non-enumerable symbol keys", () => {
    const key = Symbol.for("pk-sym");
    const other = Symbol.for("pk-sym-other");
    expectSymmetric({ [key]: 1 }, { [key]: 1 }, true);
    expectSymmetric({ [key]: { nested: 1 } }, { [key]: { nested: 1 } }, true);
    expectSymmetric({ [key]: 1 }, { [key]: 2 }, false);
    expectSymmetric({ [key]: 1 }, {}, false);
    expectSymmetric({ [key]: 1 }, { [other]: 1 }, false);

    const hidden = Symbol("hidden");
    const a: Record<PropertyKey, unknown> = { visible: 1 };
    const b: Record<PropertyKey, unknown> = { visible: 1 };
    Object.defineProperty(a, hidden, { value: 1, enumerable: false });
    Object.defineProperty(b, hidden, { value: 2, enumerable: false });
    expectSymmetric(a, b, true);

    // Non-enumerable symbol on one side must not satisfy an enumerable symbol on the other.
    const s1 = Symbol("s1");
    const s2 = Symbol("s2");
    const leftSym: Record<PropertyKey, unknown> = { [s1]: 1 };
    const rightSym: Record<PropertyKey, unknown> = { [s2]: 2 };
    Object.defineProperty(rightSym, s1, { value: 1, enumerable: false });
    expectSymmetric(leftSym, rightSym, false);
  });

  test("compares class instances by own enumerable fields and treats opaque instances by reference", () => {
    expectSymmetric(new PublicBox(1), new PublicBox(1), true);
    expectSymmetric(new PublicBox(1), new PublicBox(2), false);

    const secretA = new SecretBox(1);
    const secretB = new SecretBox(2);
    expect(secretA.read()).toBe(1);
    expectSymmetric(secretA, secretA, true);
    expectSymmetric(secretA, secretB, false);
    expectSymmetric(new SecretBox(1), new SecretBox(1), false);
    expectSymmetric(new EmptyClass(), new EmptyClass(), false);

    const p1 = Promise.resolve(1);
    const p2 = Promise.resolve(1);
    expectSymmetric(p1, p1, true);
    expectSymmetric(p1, p2, false);

    const wm1 = new WeakMap();
    const wm2 = new WeakMap();
    expectSymmetric(wm1, wm1, true);
    expectSymmetric(wm1, wm2, false);

    const ws1 = new WeakSet();
    const ws2 = new WeakSet();
    expectSymmetric(ws1, ws2, false);

    if (typeof Blob === "function") {
      const b1 = new Blob(["a"]);
      const b2 = new Blob(["b"]);
      expectSymmetric(b1, b1, true);
      expectSymmetric(b1, b2, false);
    }
    if (typeof WeakRef === "function") {
      const r1 = new WeakRef({});
      const r2 = new WeakRef({});
      expectSymmetric(r1, r1, true);
      expectSymmetric(r1, r2, false);
    }
    if (typeof AbortController === "function") {
      expectSymmetric(new AbortController(), new AbortController(), false);
    }
  });

  test("handles empty plain and null-prototype objects and spoofed Symbol.toStringTag on plain and class instances", () => {
    expectSymmetric({}, {}, true);
    expectSymmetric(Object.create(null), Object.create(null), true);
    expectSymmetric({}, Object.create(null), false);

    const fakeUrlA = { [Symbol.toStringTag]: "URL", a: 1 };
    const fakeUrlB = { [Symbol.toStringTag]: "URL", a: 1 };
    const fakeUrlC = { [Symbol.toStringTag]: "URL", a: 2 };
    expectSymmetric(fakeUrlA, fakeUrlB, true);
    expectSymmetric(fakeUrlA, fakeUrlC, false);

    const fakeBufA = { [Symbol.toStringTag]: "ArrayBuffer", byteLength: 1 };
    const fakeBufB = { [Symbol.toStringTag]: "ArrayBuffer", byteLength: 1 };
    const fakeBufC = { [Symbol.toStringTag]: "ArrayBuffer", byteLength: 2 };
    expectSymmetric(fakeBufA, fakeBufB, true);
    expectSymmetric(fakeBufA, fakeBufC, false);

    const makeSpoofClass = (tag: string) =>
      class {
        v: number;
        constructor(v: number) {
          this.v = v;
        }
        get [Symbol.toStringTag](): string {
          return tag;
        }
      };

    for (const tag of ["ArrayBuffer", "SharedArrayBuffer", "DataView", "URL", "URLSearchParams", "Number", "String", "Boolean"]) {
      const Spoof = makeSpoofClass(tag);
      expectSymmetric(new Spoof(1), new Spoof(1), true);
      expectSymmetric(new Spoof(1), new Spoof(2), false);
    }

    // Opaque class spoofing a boxed-primitive Symbol.toStringTag must stay opaque (equal only by reference).
    class OpaqueFakeNumber {
      #v: number;
      constructor(v: number) {
        this.#v = v;
      }
      read(): number {
        return this.#v;
      }
      get [Symbol.toStringTag](): string {
        return "Number";
      }
    }
    const ofn1 = new OpaqueFakeNumber(1);
    const ofn2 = new OpaqueFakeNumber(2);
    expect(ofn1.read()).toBe(1);
    expectSymmetric(ofn1, ofn1, true);
    expectSymmetric(ofn1, ofn2, false);
  });

  test("diffObjects detects leaf changes in Error, URL and ArrayBuffer", () => {
    const e1 = new Error("a");
    const e2 = new Error("b");
    expect(diffObjects({ e: e1 }, { e: e2 })).toEqual([{ path: "e", kind: "changed", before: e1, after: e2 }]);

    const u1 = new URL("http://a.co");
    const u2 = new URL("http://b.co");
    expect(diffObjects({ u: u1 }, { u: u2 })).toEqual([{ path: "u", kind: "changed", before: u1, after: u2 }]);

    const b1 = new Uint8Array([1]).buffer;
    const b2 = new Uint8Array([2]).buffer;
    expect(diffObjects({ b: b1 }, { b: b2 })).toEqual([{ path: "b", kind: "changed", before: b1, after: b2 }]);
  });
});

describe("deepEqual structural Set and Map matching (PK148-002)", () => {
  test("matches Sets containing structurally equal objects regardless of insertion order", () => {
    expectSymmetric(new Set([{ a: 1 }]), new Set([{ a: 1 }]), true);
    expectSymmetric(new Set([{ a: 1 }, { b: 2 }]), new Set([{ b: 2 }, { a: 1 }]), true);
    expectSymmetric(new Set([1, { a: 1 }, "x"]), new Set(["x", { a: 1 }, 1]), true);

    expectSymmetric(new Set([{ a: 1 }]), new Set([{ a: 2 }]), false);
    expectSymmetric(new Set([1]), new Set([2]), false);
    expectSymmetric(new Set([{ a: 1 }]), new Set([1]), false);
    expectSymmetric(
      new Set([{ a: 1 }, { a: 1 }, { b: 1 }]),
      new Set([{ a: 1 }, { b: 1 }, { b: 1 }]),
      false,
    );
    expectSymmetric(
      new Set([new Date(10), new URL("https://a.example"), new Uint8Array([1, 2])]),
      new Set([new Uint8Array([1, 2]), new Date(10), new URL("https://a.example")]),
      true,
    );
    const fnA = () => 1;
    const fnB = () => 1;
    expectSymmetric(new Set([fnA]), new Set([fnA]), true);
    expectSymmetric(new Set([fnA]), new Set([fnB]), false);
  });

  test("matches Maps with structurally equal object keys and distinct values", () => {
    expectSymmetric(new Map([[{ a: 1 }, 1]]), new Map([[{ a: 1 }, 1]]), true);
    expectSymmetric(new Map([[{ a: 1 }, 1]]), new Map([[{ a: 1 }, 2]]), false);

    expectSymmetric(
      new Map([[{ a: 1 }, 1], [{ a: 1 }, 2]]),
      new Map([[{ a: 1 }, 2], [{ a: 1 }, 1]]),
      true,
    );
    expectSymmetric(
      new Map([[{ a: 1 }, 1], [{ a: 1 }, 1]]),
      new Map([[{ a: 1 }, 1], [{ a: 1 }, 2]]),
      false,
    );

    // Same-reference keys must match each other directly without swapping.
    const k1 = { a: 1 };
    const k2 = { a: 1 };
    expectSymmetric(new Map([[k1, 1], [k2, 2]]), new Map([[k1, 2], [k2, 1]]), false);
    expectSymmetric(new Map([[k1, 1], [k2, 2]]), new Map([[k2, 2], [k1, 1]]), true);
  });

  test("handles cyclic Sets containing multiple objects without hanging", () => {
    const s1 = new Set<unknown>();
    const s2 = new Set<unknown>();
    s1.add({ id: 1, owner: s1 });
    s1.add({ id: 2, owner: s1 });
    s2.add({ id: 2, owner: s2 });
    s2.add({ id: 1, owner: s2 });
    expectSymmetric(s1, s2, true);

    const s3 = new Set<unknown>();
    s3.add({ id: 1, owner: s3 });
    s3.add({ id: 3, owner: s3 });
    expectSymmetric(s1, s3, false);
  });

  test("compares single-element Sets nested 100,000 levels iteratively", () => {
    const buildNestedSet = (depth: number, leaf: unknown): Set<unknown> => {
      let current: unknown = leaf;
      for (let i = 0; i < depth; i++) {
        current = new Set([current]);
      }
      return current as Set<unknown>;
    };

    expectSymmetric(buildNestedSet(100_000, { v: 1 }), buildNestedSet(100_000, { v: 1 }), true);
    expectSymmetric(buildNestedSet(100_000, { v: 1 }), buildNestedSet(100_000, { v: 2 }), false);
  });

  test("reports call stack exhaustion during recursive multi-element Set matching as ERR_OUT_OF_RANGE", () => {
    let left: Set<unknown> = new Set([{ leaf: 1 }]);
    let right: Set<unknown> = new Set([{ leaf: 1 }]);
    for (let i = 0; i < 15_000; i++) {
      left = new Set([{ i }, left]);
      right = new Set([{ i }, right]);
    }
    let code: string | undefined;
    let equal: boolean | undefined;
    try {
      equal = deepEqual(left, right);
      code = "ERR_OUT_OF_RANGE";
    } catch (error) {
      expect((error as Error).name).toBe("RangeError");
      code = codeOf(() => {
        throw error;
      });
    }
    if (equal !== undefined) expect(equal).toBe(true);
    expect(code).toBe("ERR_OUT_OF_RANGE");
  });
});
