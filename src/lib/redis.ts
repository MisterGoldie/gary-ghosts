import "server-only";
import { Redis } from "@upstash/redis";

let client: Redis | undefined;

/** Shared server client. Credentials are required only when Redis is used. */
export function getRedis(): Redis {
  if (client) return client;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    throw new Error("Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN on the server.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(url);
  } catch {
    throw new Error("Invalid Redis REST URL.");
  }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("Redis requires an HTTPS endpoint without embedded credentials or query parameters.");
  }

  client = new Redis({
    url,
    token,
    cache: "no-store",
    // Do not automatically repeat state-changing session or challenge commands.
    retry: false,
    signal: () => AbortSignal.timeout(5000),
  });
  return client;
}
