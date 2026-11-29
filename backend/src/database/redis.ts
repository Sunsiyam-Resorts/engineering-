import { createClient } from "redis";
import type { TemporaryStore } from "../auth/challenges.js";
export function createRedis(url: string) {
  const client = createClient({ url });
  client.on("error", () => console.error("Redis connection error"));
  const store: TemporaryStore = {
    async put(key, value, ttl) {
      await client.set("nfc:" + key, value, { EX: ttl });
    },
    async take(key) {
      return client.getDel("nfc:" + key);
    },
    async hit(key, seconds) {
      return Number(
        await client.eval(
          `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`,
          { keys: ["nfc:rate:" + key], arguments: [String(seconds)] },
        ),
      );
    },
  };
  return { client, store };
}
