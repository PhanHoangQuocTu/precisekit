import { encodeBase64Url } from "./base64url";
import { bytesToHex, getSubtleCrypto } from "./internal";
import type { BinaryEncoding } from "./internal";

export const encodeBinary = (bytes: Uint8Array, encoding: BinaryEncoding): string =>
  encoding === "hex" ? bytesToHex(bytes) : encodeBase64Url(bytes);

/** Imports an owned copy of the secret for HMAC-SHA256 and clears that copy, whether or not the import succeeds. */
export const importHmacKey = async (secret: Uint8Array<ArrayBuffer>, usage: "sign" | "verify"): Promise<CryptoKey> => {
  try {
    return await getSubtleCrypto().importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, [usage]);
  } finally {
    secret.fill(0);
  }
};
