import { afterEach, describe, expect, it, vi } from "vitest";
import { cardNumberLoginEnabled, readConfig } from "../src/config.js";

afterEach(() => vi.unstubAllEnvs());
function environment() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/reader_test");
  vi.stubEnv("REDIS_URL", "redis://localhost/15");
  vi.stubEnv("APP_ORIGIN", "https://example.com");
  vi.stubEnv("RP_ID", "example.com");
  vi.stubEnv("ENABLE_CARD_NUMBER_LOGIN", "false");
  vi.stubEnv("ENABLE_CARD_NUMBER_TEST_MODE", "false");
  vi.stubEnv("CARD_NUMBER_KEY", undefined);
  vi.stubEnv("WHATSAPP_ENABLED", "false");
  vi.stubEnv("TELEGRAM_ENABLED", "false");
}
describe("Production reader configuration", () => {
  it("requires an explicit flag and a valid private key", () => {
    environment();
    expect(cardNumberLoginEnabled(readConfig())).toBe(false);
    vi.stubEnv("ENABLE_CARD_NUMBER_LOGIN", "true");
    expect(() => readConfig()).toThrow("requires CARD_NUMBER_KEY");
    vi.stubEnv("CARD_NUMBER_KEY", "invalid");
    expect(() => readConfig()).toThrow();
    vi.stubEnv("CARD_NUMBER_KEY", "ef".repeat(32));
    const config = readConfig();
    expect(cardNumberLoginEnabled(config)).toBe(true);
    expect(cardNumberLoginEnabled({ ...config, CARD_NUMBER_KEY: "invalid" })).toBe(false);
  });
  it("keeps the development flag blocked and requires HTTPS", () => {
    environment();
    vi.stubEnv("ENABLE_CARD_NUMBER_TEST_MODE", "true");
    vi.stubEnv("CARD_NUMBER_TEST_KEY", "ab".repeat(32));
    expect(() => readConfig()).toThrow("forbidden in production");
    vi.stubEnv("ENABLE_CARD_NUMBER_LOGIN", "true");
    vi.stubEnv("CARD_NUMBER_KEY", "ef".repeat(32));
    vi.stubEnv("NODE_ENV", "development");
    expect(() => readConfig()).toThrow("not both");
    vi.stubEnv("ENABLE_CARD_NUMBER_TEST_MODE", "false");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ORIGIN", "http://example.com");
    expect(() => readConfig()).toThrow("Production requires HTTPS");
  });
});
