import { describe, it, expect } from "vitest";
import {
  encryptToken,
  decryptToken,
  encryptionReady,
} from "../src/security/integration-secrets.js";
describe("Integration secret encryption", () => {
  const config = { INTEGRATION_ENCRYPTION_KEY: "ab".repeat(32) };
  it("round-trips secrets with a fresh authenticated ciphertext each time", () => {
    const token = "123456789:private-test-token";
    const a = encryptToken(token, config),
      b = encryptToken(token, config);
    expect(a).not.toBe(b);
    expect(a).not.toContain(token);
    expect(decryptToken(a, config)).toBe(token);
  });
  it("rejects missing keys, wrong keys and tampered ciphertext without leaking secrets", () => {
    expect(encryptionReady({})).toBe(false);
    expect(() => encryptToken("secret", {})).toThrow("unavailable");
    const value = encryptToken("secret", config);
    expect(() =>
      decryptToken(value, { INTEGRATION_ENCRYPTION_KEY: "cd".repeat(32) }),
    ).toThrow("could not be opened");
    const parts = value.split(".");
    parts[3] = "AAAA";
    expect(() => decryptToken(parts.join("."), config)).toThrow(
      "could not be opened",
    );
  });
});
