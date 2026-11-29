import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import type { Config } from "../config.js";
const aad = Buffer.from("engineering:telegram:bot-token:v1");
export function encryptionReady(
  config: Pick<Config, "INTEGRATION_ENCRYPTION_KEY">,
) {
  return /^[a-f0-9]{64}$/i.test(config.INTEGRATION_ENCRYPTION_KEY ?? "");
}
function key(config: Pick<Config, "INTEGRATION_ENCRYPTION_KEY">) {
  if (!encryptionReady(config))
    throw new Error("Integration encryption is unavailable");
  return Buffer.from(config.INTEGRATION_ENCRYPTION_KEY!, "hex");
}
export function encryptToken(
  token: string,
  config: Pick<Config, "INTEGRATION_ENCRYPTION_KEY">,
) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(config), iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}
export function decryptToken(
  value: string,
  config: Pick<Config, "INTEGRATION_ENCRYPTION_KEY">,
) {
  try {
    const [version, iv, tag, body, ...extra] = value.split(".");
    if (version !== "v1" || !iv || !tag || !body || extra.length)
      throw new Error();
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key(config),
      Buffer.from(iv, "base64url"),
    );
    decipher.setAAD(aad);
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(body, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Stored integration secret could not be opened");
  }
}
export async function initializeIntegrationKey(config: Config) {
  if (config.INTEGRATION_ENCRYPTION_KEY) {
    if (!encryptionReady(config))
      throw new Error(
        "Integration encryption key must contain 32 random bytes in hexadecimal",
      );
    return;
  }
  if (config.NODE_ENV !== "development") return;
  // Local development only. Production must inject the key from its secret manager.
  const file = new URL("../../.env.integration", import.meta.url);
  try {
    const created = await open(
      file,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
      0o600,
    );
    try {
      await created.writeFile(randomBytes(32).toString("hex"));
    } finally {
      await created.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST")
      throw new Error(
        "Local integration encryption key could not be provisioned",
      );
  }
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || (stat.mode & 0o077) !== 0)
      throw new Error("Local integration key permissions must be private");
    const value = (await handle.readFile("utf8")).trim();
    if (!/^[a-f0-9]{64}$/i.test(value))
      throw new Error("Local integration encryption key is invalid");
    config.INTEGRATION_ENCRYPTION_KEY = value;
  } finally {
    await handle.close();
  }
}
