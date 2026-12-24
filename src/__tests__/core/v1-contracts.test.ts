import * as kit from "../../index";
import * as asyncEntry from "../../entries/async";
import { countBy, getErrorCode, groupBy, hasErrorCode, keyBy, sortBy, unique } from "../../index";

describe("v1.0.0-rc.1 Clean 1.0 contracts", () => {
  it("no longer exports deprecated sleep/retry or internal sort helpers", () => {
    const rootRecord = kit as Record<string, unknown>;
    const asyncRecord = asyncEntry as Record<string, unknown>;
    for (const removed of ["sleep", "retry", "merge", "countingSortByDigit", "heapify"]) {
      expect(removed in rootRecord).toBe(false);
      expect(removed in asyncRecord).toBe(false);
    }
    expect(typeof kit.wait).toBe("function");
    expect(typeof kit.withRetry).toBe("function");
    expect(typeof kit.mergeSort).toBe("function");
    expect(typeof kit.heapSort).toBe("function");
    expect(typeof kit.radixSort).toBe("function");
  });

  it("orders sortBy keys via defaultCompare and rejects NaN keys with ERR_INVALID_NUMBER", () => {
    const items = [{ k: 3 }, { k: 1 }, { k: 2 }] as const;
    expect(sortBy(items, (x) => x.k)).toEqual([{ k: 1 }, { k: 2 }, { k: 3 }]);
    expect(sortBy(items, (x) => x.k, "desc")).toEqual([{ k: 3 }, { k: 2 }, { k: 1 }]);

    const bigItems = [{ k: 3n }, { k: 1n }, { k: 2n }] as const;
    expect(sortBy(bigItems, (x) => x.k)).toEqual([{ k: 1n }, { k: 2n }, { k: 3n }]);

    let caught: unknown;
    try {
      sortBy([{ k: 1 }, { k: NaN }], (x) => x.k);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TypeError);
    expect(hasErrorCode(caught, "ERR_INVALID_NUMBER")).toBe(true);
    expect(getErrorCode(caught)).toBe("ERR_INVALID_NUMBER");
  });

  it("supports unknown-returning KeySelector across collection helpers", () => {
    const rows = [{ id: 1, tag: "a" }, { id: 2, tag: "b" }, { id: 1, tag: "a" }] as const;
    const byId = (r: { id: number }): unknown => r.id;
    const byTag = (r: { tag: string }): unknown => r.tag;
    expect(unique(rows, byId)).toEqual([{ id: 1, tag: "a" }, { id: 2, tag: "b" }]);
    expect(groupBy(rows, byTag)).toEqual({
      a: [{ id: 1, tag: "a" }, { id: 1, tag: "a" }],
      b: [{ id: 2, tag: "b" }],
    });
    expect(countBy(rows, byTag)).toEqual({ a: 2, b: 1 });
    expect(keyBy(rows, byId)).toEqual({ "1": { id: 1, tag: "a" }, "2": { id: 2, tag: "b" } });
  });
});
