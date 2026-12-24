import { decodeBase64Url, encodeBase64Url } from "../../index";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

describe("decodeBase64Url trailing bits", () => {
  it.each([["two", "_", 16], ["three", "-_", 4]])("accepts a %s-character tail only when its unused bits are zero", (_, head, step) => {
    [...ALPHABET].forEach((last, value) => {
      const text = `QUJD${head}${last}`;
      if (value % step === 0) {
        const bytes = decodeBase64Url(text);
        expect(Array.from(bytes)).toEqual(Array.from(Buffer.from(text, "base64url")));
        expect(encodeBase64Url(bytes)).toBe(text);
      } else {
        expect(() => decodeBase64Url(text)).toThrow("non-canonical trailing base64url bits");
      }
    });
  });

  it("matches the platform encoder for every remainder length", () => {
    for (let length = 0; length < 40; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 97 + length * 31) & 255);
      expect(encodeBase64Url(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
    }
  });
});
