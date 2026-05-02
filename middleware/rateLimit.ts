import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { NextApiRequest, NextApiResponse } from 'next';
import cryptoNode from 'crypto';

const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const createLimiter = redis ? new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(500, '1 h'),
}) : null;

const getLimiter = redis ? new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '1 m'),
}) : null;

const deleteLimiter = redis ? new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '1 m'),
}) : null;

// Fix #8: In-memory fallback rate limiter for when Redis is unavailable.
// Uses a simple sliding-window counter per IP. Generous limits to avoid
// false-blocking legitimate users, but sufficient to prevent abuse.
const FALLBACK_WINDOW_MS = 60_000; // 1 minute
const FALLBACK_MAX_REQUESTS: Record<string, number> = {
  create: 20,
  get: 60,
  delete: 10,
};
const fallbackStore = new Map<string, { count: number; windowStart: number }>();

function fallbackRateLimit(key: string, type: 'create' | 'get' | 'delete'): boolean {
  const now = Date.now();
  const entry = fallbackStore.get(key);
  const max = FALLBACK_MAX_REQUESTS[type] ?? 30;

  if (!entry || now - entry.windowStart > FALLBACK_WINDOW_MS) {
    fallbackStore.set(key, { count: 1, windowStart: now });
    return true;
  }

  entry.count++;
  if (entry.count > max) return false;
  return true;
}

// Periodically clean up stale fallback entries to prevent memory leaks
let lastCleanup = Date.now();
function cleanupFallbackStore() {
  const now = Date.now();
  if (now - lastCleanup < 120_000) return; // Clean every 2 min max
  lastCleanup = now;
  for (const [k, v] of fallbackStore.entries()) {
    if (now - v.windowStart > FALLBACK_WINDOW_MS * 2) fallbackStore.delete(k);
  }
}

export async function rateLimit(
  req: NextApiRequest,
  res: NextApiResponse,
  type: 'create' | 'get' | 'delete'
): Promise<boolean> {
  if (!redis) return true; // Skip if no Redis configured

  // Lazy check — do not throw at module load time
  const IP_HASH_SALT = process.env.IP_HASH_SALT;
  if (!IP_HASH_SALT) {
    // IP_HASH_SALT not set — rate limiting disabled (silent)
    return true;
  }

  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  const ipHash = cryptoNode.createHash('sha256').update(String(ip) + IP_HASH_SALT).digest('hex');

  let limiter: Ratelimit | null = null;
  if (type === 'create') limiter = createLimiter;
  else if (type === 'get') limiter = getLimiter;
  else if (type === 'delete') limiter = deleteLimiter;

  if (limiter) {
    try {
      const { success, limit, reset, remaining } = await limiter.limit(`ratelimit_${type}_${ipHash}`);
      if (!success) {
        res.setHeader('X-RateLimit-Limit', limit.toString());
        res.setHeader('X-RateLimit-Remaining', remaining.toString());
        res.setHeader('X-RateLimit-Reset', reset.toString());
        res.status(429).json({ error: 'Too many requests. Please try again later.' });
        return false;
      }
    } catch (redisError) {
      // Fix #8: Fall back to in-memory rate limiting instead of failing open.
      // Redis error logged silently — no forensic trail
      cleanupFallbackStore();
      const fallbackKey = `ratelimit_${type}_${ipHash}`;
      if (!fallbackRateLimit(fallbackKey, type)) {
        res.status(429).json({ error: 'Too many requests. Please try again later.' });
        return false;
      }
    }
  }
  return true;
}
