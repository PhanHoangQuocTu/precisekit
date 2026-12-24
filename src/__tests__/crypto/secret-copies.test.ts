import { toOwnedBytes } from "../../modules/crypto/internal";
import { hmacSha256, signJwtHs256, verifyHmacSha256, verifyJwtHs256 } from "../../index";

describe("internal copies of HMAC secrets", () => {
  const secret = new Uint8Array(32).fill(7);
  const spyOnImport = () => jest.spyOn(globalThis.crypto.subtle, "importKey");
  let importKey: ReturnType<typeof spyOnImport>;
  const importedKeys = (): Uint8Array[] => importKey.mock.calls.map((call) => call[1] as unknown as Uint8Array);

  beforeEach(() => {
    importKey = spyOnImport();
  });
  afterEach(() => {
    importKey.mockRestore();
  });

  it("are cleared after a successful import, while the caller's bytes stay intact", async () => {
    const mac = await hmacSha256(secret, "message");
    await expect(verifyHmacSha256(secret, "message", mac)).resolves.toBe(true);
    const token = await signJwtHs256({ sub: "a" }, secret);
    await expect(verifyJwtHs256(token, secret)).resolves.toMatchObject({ valid: true });
    expect(importedKeys()).toHaveLength(4);
    for (const key of importedKeys()) expect(Array.from(key)).toEqual(Array(32).fill(0));
    expect(Array.from(secret)).toEqual(Array(32).fill(7));
  });

  it("are cleared when the import fails", async () => {
    importKey.mockRejectedValueOnce(new Error("import failed"));
    await expect(hmacSha256(secret, "message")).rejects.toThrow("import failed");
    expect(Array.from(importedKeys()[0]!)).toEqual(Array(32).fill(0));
  });
});

test("the byte ownership boundary rejects unsupported input before copying", () => {
  expect(() => toOwnedBytes(42 as never, "input")).toThrow(TypeError);
});
