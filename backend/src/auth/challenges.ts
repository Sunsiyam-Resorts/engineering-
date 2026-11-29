import { randomBytes } from "node:crypto";
export interface TemporaryStore {
  put(key: string, value: string, ttl: number): Promise<void>;
  take(key: string): Promise<string | null>;
  hit(key: string, windowSeconds: number): Promise<number>;
}
export type Challenge = {
  challenge: string;
  kind: "login" | "register";
  sessionHash?: string;
  userId?: string;
  label?: string;
};
export function opaqueToken() {
  return randomBytes(32).toString("base64url");
}
export class Challenges {
  constructor(
    private store: TemporaryStore,
    private ttl: number,
  ) {}
  async issue(record: Challenge) {
    const id = opaqueToken();
    await this.store.put("challenge:" + id, JSON.stringify(record), this.ttl);
    return id;
  }
  async consume(id: string | undefined): Promise<Challenge | null> {
    if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
    const value = await this.store.take("challenge:" + id);
    return value ? (JSON.parse(value) as Challenge) : null;
  }
}
