function createEventGuard({
  maxPerWindow = 60,
  windowMs = 60000,
  viewCooldownMs = 60000,
  clickCooldownMs = 10000
} = {}) {
  const rateBuckets = new Map();
  const dedupCache = new Map();

  function prune(now) {
    if (rateBuckets.size > 500) {
      for (const [key, timestamps] of rateBuckets) {
        const recent = timestamps.filter(ts => now - ts < windowMs);
        if (recent.length) rateBuckets.set(key, recent);
        else rateBuckets.delete(key);
      }
    }
    if (dedupCache.size > 2000) {
      const maxCooldown = Math.max(viewCooldownMs, clickCooldownMs);
      for (const [key, ts] of dedupCache) {
        if (now - ts >= maxCooldown) dedupCache.delete(key);
      }
    }
  }

  function check(clientKey, postId, eventType, now = Date.now()) {
    prune(now);
    const recent = (rateBuckets.get(clientKey) || []).filter(ts => now - ts < windowMs);
    if (recent.length >= maxPerWindow) {
      rateBuckets.set(clientKey, recent);
      return 'RATE_LIMITED';
    }
    recent.push(now);
    rateBuckets.set(clientKey, recent);

    const cooldown = eventType === 'CONTACT_CLICK' ? clickCooldownMs : viewCooldownMs;
    const dedupKey = `${clientKey}:${postId}:${eventType}`;
    const lastSeen = dedupCache.get(dedupKey);
    if (lastSeen !== undefined && now - lastSeen < cooldown) {
      return 'DUPLICATE';
    }
    dedupCache.set(dedupKey, now);
    return 'ALLOW';
  }

  function reset() {
    rateBuckets.clear();
    dedupCache.clear();
  }

  return { check, reset };
}

module.exports = { createEventGuard };
