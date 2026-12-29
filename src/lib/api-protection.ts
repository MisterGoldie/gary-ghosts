import { createHash } from "node:crypto";
import { isIP } from "node:net";

type Bucket = { count: number; expires: number };
type Category = "wallet" | "metadata" | "model";
const limits = { wallet: 30, metadata: 120, model: 12 } as const;

// Only a proxy that overwrites this header may supply the client address.
export function apiClientKey(request: Request, env = process.env) {
  const header = env.VERCEL === "1" ? "x-vercel-forwarded-for" : env.API_TRUSTED_IP_HEADER;
  const value = header ? request.headers.get(header)?.split(",")[0]?.trim() : undefined;
  const identity = value && isIP(value) ? value : "unidentified";
  return createHash("sha256").update(identity).digest("hex");
}

export function createApiRateLimiter(now = Date.now, maxClients = 5000) {
  const buckets = new Map<string, Bucket>();
  function take(key: string, limit: number) {
    const time = now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.expires <= time) {
      if (buckets.size >= maxClients) {
        for (const [id, value] of buckets) if (value.expires <= time) buckets.delete(id);
        // Never evict active client limits to make space for an attacker.
        if (buckets.size >= maxClients) return 60;
      }
      bucket = { count: 0, expires: time + 60_000 };
      buckets.set(key, bucket);
    }
    if (bucket.count >= limit) return Math.max(1, Math.ceil((bucket.expires - time) / 1000));
    bucket.count++;
    return 0;
  }
  return function check(request: Request, category: Category) {
    const clientRetry = take(category + ":" + apiClientKey(request), limits[category]);
    const globalRetry = clientRetry ? 0 : take(category + ":all", category === "wallet" ? 600 : 1800);
    const retry = clientRetry || globalRetry;
    return retry ? Response.json({ error: "Too many requests. Please try again shortly." }, {
      status: 429,
      headers: { "Cache-Control": "no-store", "Retry-After": String(retry) },
    }) : undefined;
  };
}

export const checkApiRateLimit = createApiRateLimiter();

type RateLimitRedis = { eval(script: string, keys: string[], args: string[]): Promise<unknown> };

const sharedWalletRateLimitScript = `
local clientCount = redis.call("INCR", KEYS[1])
if clientCount == 1 then redis.call("EXPIRE", KEYS[1], ARGV[3]) end
if clientCount > tonumber(ARGV[1]) then
  local ttl = redis.call("TTL", KEYS[1])
  if ttl < 1 then ttl = tonumber(ARGV[3]) end
  return {1, ttl}
end
local globalCount = redis.call("INCR", KEYS[2])
if globalCount == 1 then redis.call("EXPIRE", KEYS[2], ARGV[3]) end
if globalCount > tonumber(ARGV[2]) then
  local ttl = redis.call("TTL", KEYS[2])
  if ttl < 1 then ttl = tonumber(ARGV[3]) end
  return {2, ttl}
end
return {0, 0}
`;

export function createSharedWalletRateLimiter(getRedis: () => RateLimitRedis, environment = process.env.VERCEL_ENV || process.env.NODE_ENV || "development") {
  const namespace = environment.replace(/[^a-zA-Z0-9_-]/g, "_");
  return async function check(request: Request) {
    try {
      const result = await getRedis().eval(sharedWalletRateLimitScript, [
        `garyghosts:rate-limit:${namespace}:wallet:client:${apiClientKey(request)}`,
        `garyghosts:rate-limit:${namespace}:wallet:global`,
      ], ["30", "600", "60"]);
      if (!Array.isArray(result) || result.length !== 2) throw new Error("Unexpected shared rate-limit response.");
      const [limit, retryAfter] = result.map(Number);
      if (limit === 0) return undefined;
      if ((limit !== 1 && limit !== 2) || !Number.isFinite(retryAfter) || retryAfter < 1) {
        throw new Error("Unexpected shared rate-limit response.");
      }
      return Response.json({ error: "Too many requests. Please try again shortly." }, {
        status: 429,
        headers: { "Cache-Control": "no-store", "Retry-After": String(retryAfter) },
      });
    } catch {
      return Response.json({ error: "Wallet authentication is temporarily unavailable." }, {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "5" },
      });
    }
  };
}

export class UpstreamBusyError extends Error {
  constructor() { super("Gallery requests are busy. Please try again shortly."); }
}

export function createWorkPool(concurrency: number, maxQueue: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  function drain() { while (active < concurrency && queue.length) queue.shift()!(); }
  return function run<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
    signal.throwIfAborted();
    if (active >= concurrency && queue.length >= maxQueue) return Promise.reject(new UpstreamBusyError());
    return new Promise<T>((resolve, reject) => {
      const abort = () => {
        const index = queue.indexOf(start);
        if (index !== -1) { queue.splice(index, 1); reject(signal.reason); }
      };
      const start = () => {
        signal.removeEventListener("abort", abort);
        if (signal.aborted) { reject(signal.reason); return; }
        active++;
        Promise.resolve().then(work).then(resolve, reject).finally(() => { active--; drain(); });
      };
      if (active < concurrency) start();
      else { queue.push(start); signal.addEventListener("abort", abort, { once: true }); }
    });
  };
}

// A cancelled subscriber must not cancel work another request is still using.
export function createCachedWork<T>({ ttlMs, maxEntries, concurrency, maxQueue }: {
  ttlMs: number; maxEntries: number; concurrency: number; maxQueue: number;
}, now = Date.now) {
  const cache = new Map<string, { data: T; expires: number }>();
  type Job = { controller: AbortController; promise: Promise<T>; users: number; settled: boolean };
  const pending = new Map<string, Job>();
  const run = createWorkPool(concurrency, maxQueue);
  return function load(key: string, work: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const hit = cache.get(key);
    if (hit && hit.expires > now()) return Promise.resolve(hit.data);
    cache.delete(key);
    let job = pending.get(key);
    if (!job) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new DOMException("Gallery lookup timed out.", "TimeoutError")), 25_000);
      timer.unref?.();
      const created: Job = { controller, promise: undefined!, users: 0, settled: false };
      created.promise = run(() => work(controller.signal), controller.signal).then(data => {
        controller.signal.throwIfAborted();
        if (cache.size >= maxEntries) cache.delete(cache.keys().next().value!);
        cache.set(key, { data, expires: now() + ttlMs });
        return data;
      }).finally(() => {
        created.settled = true;
        clearTimeout(timer);
        if (pending.get(key) === created) pending.delete(key);
      });
      job = created;
      pending.set(key, job);
    }
    const shared = job;
    shared.users++;
    return new Promise<T>((resolve, reject) => {
      let finished = false;
      const finish = () => {
        if (finished) return false;
        finished = true;
        signal?.removeEventListener("abort", abort);
        if (--shared.users === 0 && !shared.settled) {
          if (pending.get(key) === shared) pending.delete(key);
          shared.controller.abort(new DOMException("Request cancelled.", "AbortError"));
        }
        return true;
      };
      const abort = () => { if (finish()) reject(signal!.reason); };
      signal?.addEventListener("abort", abort, { once: true });
      shared.promise.then(data => { if (finish()) resolve(data); }, error => { if (finish()) reject(error); });
    });
  };
}
