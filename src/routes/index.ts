import express from 'express';
import { authRoutes } from './auth';
import { userRoutes } from './users';
import { contentRoutes } from './content';
import { brandVoiceRoutes } from './brandVoices';
import { templateRoutes } from './templates';
import { billingRoutes } from './billing';
import { analyticsRoutes } from './analytics';
import { asyncHandler } from '@/middleware/errorHandler';
import { loggerHelpers } from '@/utils/logger';

const router = express.Router();

// Health check endpoint
router.get('/health', asyncHandler(async (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
  });
}));

// API status endpoint with more detailed information
router.get('/status', asyncHandler(async (req, res) => {
  const { db } = await import('@/config/database');
  const { cache } = await import('@/config/redis');

  try {
    // Test database connection
    await db.$queryRaw`SELECT 1`;
    const dbStatus = 'connected';

    // Test Redis connection
    await cache.ping();
    const redisStatus = 'connected';

    // Get basic stats
    const [userCount, contentCount] = await Promise.all([
      db.user.count(),
      db.contentGeneration.count(),
    ]);

    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      services: {
        database: dbStatus,
        redis: redisStatus,
      },
      stats: {
        totalUsers: userCount,
        totalContentGenerations: contentCount,
      },
      uptime: process.uptime(),
      memory: process.memoryUsage(),
    });
  } catch (error) {
    loggerHelpers.logError('Status check failed', error as Error);
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Service unavailable',
    });
  }
}));

// Mount route modules
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/content', contentRoutes);
router.use('/brand-voices', brandVoiceRoutes);
router.use('/templates', templateRoutes);
router.use('/billing', billingRoutes);
router.use('/analytics', analyticsRoutes);

// API documentation endpoint
router.get('/docs', asyncHandler(async (req, res) => {
  const apiDocs = {
    title: 'ContentCraft AI API',
    version: '1.0.0',
    description: 'AI-powered content creation platform API',
    baseUrl: `${req.protocol}://${req.get('host')}/api`,
    endpoints: {
      authentication: {
        prefix: '/auth',
        endpoints: [
          'POST /register - Register new user',
          'POST /login - User login',
          'POST /refresh - Refresh access token',
          'POST /logout - User logout',
          'PUT /change-password - Change password',
          'GET /profile - Get user profile',
        ],
      },
      users: {
        prefix: '/users',
        endpoints: [
          'GET /profile - Get current user profile',
          'PUT /profile - Update user profile',
          'GET /stats - Get user statistics',
          'DELETE /account - Delete user account',
          'GET / - List all users (admin)',
          'GET /:id - Get specific user (admin)',
          'PUT /:id - Update user (admin)',
        ],
      },
      content: {
        prefix: '/content',
        endpoints: [
          'POST /generate - Generate new content',
          'GET / - Get content history',
          'GET /:id - Get specific content',
          'PUT /:id - Update content',
          'DELETE /:id - Delete content',
        ],
      },
      brandVoices: {
        prefix: '/brand-voices',
        endpoints: [
          'GET / - List brand voices',
          'POST / - Create brand voice',
          'GET /:id - Get specific brand voice',
          'PUT /:id - Update brand voice',
          'DELETE /:id - Delete brand voice',
          'POST /:id/set-default - Set as default',
          'POST /:id/duplicate - Duplicate brand voice',
          'GET /:id/analytics - Get usage analytics',
        ],
      },
      templates: {
        prefix: '/templates',
        endpoints: [
          'GET / - List templates',
          'POST / - Create template',
          'GET /:id - Get specific template',
          'PUT /:id - Update template',
          'DELETE /:id - Delete template',
          'POST /:id/use - Use template to generate content',
          'POST /:id/duplicate - Duplicate template',
          'GET /:id/analytics - Get usage analytics',
        ],
      },
      billing: {
        prefix: '/billing',
        endpoints: [
          'GET /subscription - Get current subscription',
          'GET /plans - Get available plans',
          'POST /checkout - Create checkout session',
          'POST /portal - Create customer portal session',
          'GET /history - Get billing history',
          'POST /cancel - Cancel subscription',
          'POST /reactivate - Reactivate subscription',
          'POST /webhook - Stripe webhook handler',
        ],
      },
      analytics: {
        prefix: '/analytics',
        endpoints: [
          'GET /dashboard - Get analytics dashboard',
          'GET /content - Get content analytics',
          'GET /trends - Get usage trends',
          'GET /performance - Get performance metrics',
          'GET /admin/platform - Platform analytics (admin)',
          'GET /admin/users - User analytics (admin)',
        ],
      },
    },
    authentication: {
      type: 'Bearer Token',
      header: 'Authorization: Bearer <token>',
      description: 'Most endpoints require authentication. Include the JWT token in the Authorization header.',
    },
    errorHandling: {
      format: {
        error: 'Error message',
        statusCode: 'HTTP status code',
        timestamp: 'ISO timestamp',
        path: 'Request path',
      },
      commonErrors: {
        400: 'Bad Request - Invalid input data',
        401: 'Unauthorized - Authentication required',
        403: 'Forbidden - Insufficient permissions',
        404: 'Not Found - Resource not found',
        429: 'Too Many Requests - Rate limit exceeded',
        500: 'Internal Server Error - Server error',
      },
    },
    rateLimit: {
      default: '100 requests per 15 minutes',
      authenticated: 'Based on subscription tier',
      contentGeneration: 'Based on subscription limits',
    },
  };

  res.json(apiDocs);
}));

// API metrics endpoint (basic)
router.get('/metrics', asyncHandler(async (req, res) => {
  const { db } = await import('@/config/database');

  try {
    const [totalUsers, totalContent, activeUsers] = await Promise.all([
      db.user.count(),
      db.contentGeneration.count(),
      db.user.count({
        where: {
          lastLoginAt: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
          },
        },
      }),
    ]);

    res.json({
      timestamp: new Date().toISOString(),
      metrics: {
        total_users: totalUsers,
        total_content_generations: totalContent,
        active_users_30d: activeUsers,
        uptime_seconds: process.uptime(),
      },
    });
  } catch (error) {
    loggerHelpers.logError('Metrics endpoint failed', error as Error);
    res.status(503).json({
      error: 'Metrics unavailable',
      timestamp: new Date().toISOString(),
    });
  }
}));

export { router as apiRoutes };
export default router;