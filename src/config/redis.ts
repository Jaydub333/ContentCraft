import { createClient, RedisClientType } from 'redis';
import { logger } from '@/utils/logger';

// Global Redis client instance
let redisClient: RedisClientType;

// Redis configuration
const redisConfig = {
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    connectTimeout: 10000,
    lazyConnect: true,
  },
  retryDelayOnFailover: 100,
  enableAutoPipelining: true,
};

// Create Redis client
function createRedisClient(): RedisClientType {
  const client = createClient(redisConfig);

  // Error handling
  client.on('error', (error) => {
    logger.error('Redis Client Error:', error);
  });

  client.on('connect', () => {
    logger.info('✅ Redis client connected');
  });

  client.on('ready', () => {
    logger.info('✅ Redis client ready');
  });

  client.on('end', () => {
    logger.info('Redis client disconnected');
  });

  client.on('reconnecting', () => {
    logger.info('Redis client reconnecting...');
  });

  return client;
}

// Get Redis client instance (singleton pattern)
export function getRedisClient(): RedisClientType {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
}

// Connect to Redis
export async function connectRedis(): Promise<void> {
  try {
    if (!redisClient) {
      redisClient = createRedisClient();
    }

    if (!redisClient.isOpen) {
      await redisClient.connect();
    }

    // Test the connection
    await redisClient.ping();
    
    logger.info('✅ Redis connected successfully');
  } catch (error) {
    logger.error('❌ Failed to connect to Redis:', error);
    throw error;
  }
}

// Disconnect from Redis
export async function disconnectRedis(): Promise<void> {
  try {
    if (redisClient && redisClient.isOpen) {
      await redisClient.quit();
      logger.info('✅ Redis disconnected successfully');
    }
  } catch (error) {
    logger.error('❌ Failed to disconnect from Redis:', error);
    throw error;
  }
}

// Health check for Redis
export async function checkRedisHealth(): Promise<boolean> {
  try {
    if (!redisClient || !redisClient.isOpen) {
      return false;
    }

    const result = await redisClient.ping();
    return result === 'PONG';
  } catch (error) {
    logger.error('Redis health check failed:', error);
    return false;
  }
}

// Cache helper functions
export class CacheService {
  private client: RedisClientType;

  constructor() {
    this.client = getRedisClient();
  }

  // Set cache with TTL
  async set(key: string, value: any, ttlSeconds: number = 3600): Promise<void> {
    try {
      const serializedValue = JSON.stringify(value);
      await this.client.setEx(key, ttlSeconds, serializedValue);
    } catch (error) {
      logger.error('Cache set error:', error);
      throw error;
    }
  }

  // Get cache
  async get<T>(key: string): Promise<T | null> {
    try {
      const value = await this.client.get(key);
      if (!value) return null;
      return JSON.parse(value) as T;
    } catch (error) {
      logger.error('Cache get error:', error);
      return null;
    }
  }

  // Delete cache
  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (error) {
      logger.error('Cache delete error:', error);
      throw error;
    }
  }

  // Check if key exists
  async exists(key: string): Promise<boolean> {
    try {
      const result = await this.client.exists(key);
      return result === 1;
    } catch (error) {
      logger.error('Cache exists error:', error);
      return false;
    }
  }

  // Increment counter
  async incr(key: string, ttlSeconds?: number): Promise<number> {
    try {
      const result = await this.client.incr(key);
      if (ttlSeconds && result === 1) {
        await this.client.expire(key, ttlSeconds);
      }
      return result;
    } catch (error) {
      logger.error('Cache increment error:', error);
      throw error;
    }
  }

  // Set with pattern-based expiry
  async setWithPattern(pattern: string, key: string, value: any, ttlSeconds: number = 3600): Promise<void> {
    const fullKey = `${pattern}:${key}`;
    await this.set(fullKey, value, ttlSeconds);
  }

  // Get with pattern
  async getWithPattern<T>(pattern: string, key: string): Promise<T | null> {
    const fullKey = `${pattern}:${key}`;
    return await this.get<T>(fullKey);
  }

  // Delete with pattern
  async delWithPattern(pattern: string, key: string): Promise<void> {
    const fullKey = `${pattern}:${key}`;
    await this.del(fullKey);
  }

  // Clear all keys with pattern
  async clearPattern(pattern: string): Promise<void> {
    try {
      const keys = await this.client.keys(`${pattern}:*`);
      if (keys.length > 0) {
        await this.client.del(keys);
      }
    } catch (error) {
      logger.error('Cache clear pattern error:', error);
      throw error;
    }
  }
}

// Export cache service instance
export const cache = new CacheService();

// Export Redis client
export const redis = getRedisClient();

// Graceful shutdown handler
process.on('beforeExit', async () => {
  await disconnectRedis();
});

export default redis;