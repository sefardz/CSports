import Redis from 'ioredis';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSeconds = 30): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}

class HybridCache {
  private memory = new MemoryCache();
  private redis: Redis | null = null;
  private redisReady = false;

  constructor() {
    const redisUrl = (process.env['REDIS_URL'] || '').trim();
    if (redisUrl) {
      try {
        this.redis = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          connectTimeout: 3000,
          retryStrategy: (times) => (times > 5 ? null : Math.min(times * 500, 3000)),
        });
        this.redis.on('ready', () => {
          this.redisReady = true;
        });
        this.redis.on('error', () => {
          this.redisReady = false;
        });
        this.redis.connect().catch(() => {
          this.redisReady = false;
        });
      } catch {
        this.redis = null;
      }
    }
  }

  getBackend(): 'redis' | 'memory' {
    return this.redis && this.redisReady ? 'redis' : 'memory';
  }

  get<T>(key: string): T | null {
    return this.memory.get<T>(key);
  }

  async getAsync<T>(key: string): Promise<T | null> {
    if (this.redis && this.redisReady) {
      try {
        const raw = await this.redis.get(key);
        if (raw) return JSON.parse(raw) as T;
      } catch {
        // fallback to memory
      }
    }
    return this.memory.get<T>(key);
  }

  set<T>(key: string, value: T, ttlSeconds = 30): void {
    this.memory.set(key, value, ttlSeconds);
    if (this.redis && this.redisReady) {
      this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => {});
    }
  }

  async setAsync<T>(key: string, value: T, ttlSeconds = 30): Promise<void> {
    this.memory.set(key, value, ttlSeconds);
    if (this.redis && this.redisReady) {
      try {
        await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      } catch {
        // memory fallback already updated
      }
    }
  }

  invalidatePrefix(prefix: string): void {
    this.memory.invalidatePrefix(prefix);
    if (this.redis && this.redisReady) {
      this.redis
        .keys(`${prefix}*`)
        .then((keys) => {
          if (keys.length > 0) return this.redis?.del(...keys);
          return undefined;
        })
        .catch(() => {});
    }
  }

  async invalidatePrefixAsync(prefix: string): Promise<void> {
    this.memory.invalidatePrefix(prefix);
    if (this.redis && this.redisReady) {
      try {
        const keys = await this.redis.keys(`${prefix}*`);
        if (keys.length > 0) await this.redis.del(...keys);
      } catch {
        // ignore
      }
    }
  }

  clear(): void {
    this.memory.clear();
  }

  async close(): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redisReady = false;
    }
  }
}

export const appCache = new HybridCache();
