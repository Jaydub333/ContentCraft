import { PrismaClient } from '@prisma/client';
import { logger } from '@/utils/logger';

// Global Prisma client instance
let prisma: PrismaClient;

// Prisma client configuration
const prismaConfig = {
  log: [
    {
      emit: 'event' as const,
      level: 'query' as const,
    },
    {
      emit: 'event' as const,
      level: 'error' as const,
    },
    {
      emit: 'event' as const,
      level: 'info' as const,
    },
    {
      emit: 'event' as const,
      level: 'warn' as const,
    },
  ],
  errorFormat: 'pretty' as const,
};

// Initialize Prisma client
function createPrismaClient(): PrismaClient {
  const client = new PrismaClient(prismaConfig);

  // Log database queries in development
  if (process.env.NODE_ENV === 'development') {
    client.$on('query', (e) => {
      logger.debug('Database Query:', {
        query: e.query,
        params: e.params,
        duration: `${e.duration}ms`,
      });
    });
  }

  // Log database errors
  client.$on('error', (e) => {
    logger.error('Database Error:', e);
  });

  // Log database info
  client.$on('info', (e) => {
    logger.info('Database Info:', e.message);
  });

  // Log database warnings
  client.$on('warn', (e) => {
    logger.warn('Database Warning:', e.message);
  });

  return client;
}

// Get Prisma client instance (singleton pattern)
export function getPrismaClient(): PrismaClient {
  if (!prisma) {
    prisma = createPrismaClient();
  }
  return prisma;
}

// Connect to database
export async function connectDatabase(): Promise<void> {
  try {
    if (!prisma) {
      prisma = createPrismaClient();
    }

    // Test the connection
    await prisma.$connect();
    
    // Run a simple query to verify connection
    await prisma.$queryRaw`SELECT 1`;
    
    logger.info('✅ Database connected successfully');
  } catch (error) {
    logger.error('❌ Failed to connect to database:', error);
    throw error;
  }
}

// Disconnect from database
export async function disconnectDatabase(): Promise<void> {
  try {
    if (prisma) {
      await prisma.$disconnect();
      logger.info('✅ Database disconnected successfully');
    }
  } catch (error) {
    logger.error('❌ Failed to disconnect from database:', error);
    throw error;
  }
}

// Health check for database
export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    if (!prisma) {
      return false;
    }

    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    logger.error('Database health check failed:', error);
    return false;
  }
}

// Transaction helper
export async function withTransaction<T>(
  callback: (prisma: PrismaClient) => Promise<T>
): Promise<T> {
  const client = getPrismaClient();
  return await client.$transaction(callback);
}

// Export the Prisma client instance
export const db = getPrismaClient();

// Graceful shutdown handler
process.on('beforeExit', async () => {
  await disconnectDatabase();
});

export default db;