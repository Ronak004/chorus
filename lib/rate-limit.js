export function createRateLimiter({ windowMs = 60_000, max = 15 } = {}) {
  const buckets = new Map();
  let lastSweep = Date.now();

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    if (now - lastSweep > windowMs) {
      for (const [key, timestamps] of buckets.entries()) {
        const fresh = timestamps.filter((t) => now - t < windowMs);
        if (fresh.length === 0) buckets.delete(key);
        else buckets.set(key, fresh);
      }
      lastSweep = now;
    }

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const existing = buckets.get(ip) || [];
    const fresh = existing.filter((t) => now - t < windowMs);

    if (fresh.length >= max) {
      const oldest = fresh[0];
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Too many analysis requests. Please wait ${retryAfterSec}s and retry manually.`,
      });
    }

    fresh.push(now);
    buckets.set(ip, fresh);
    return next();
  };
}
