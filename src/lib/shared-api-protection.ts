import "server-only";
import { getRedis } from "./redis";
import { createSharedWalletRateLimiter } from "./api-protection";

export const checkSharedWalletRateLimit = createSharedWalletRateLimiter(getRedis);
