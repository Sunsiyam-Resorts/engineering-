import { randomBytes } from "node:crypto";
export interface TemporaryStore {
  put(key: string, value: string, ttl: number): Promise<void>;
  take(key: string): Promise<string | null>;
  hit(key: string, windowSeconds: number): Promise<number>;
}
export function opaqueToken() {
  return randomBytes(32).toString("base64url");
}
