import express from 'express';
import { z } from 'zod';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { authenticate, adminOnly } from '@/middleware/auth';
import { loggerHelpers } from '@/utils/logger';
import { ContentType, SubscriptionTier, AIProvider } from '@prisma/client';

const router = express.Router();

// Validation schemas
const analyticsQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  period: z.enum(['day', 'week', 'month', 'year']).default('month'),
  contentType: z.nativeEnum(ContentType).optional(),
  aiProvider: z.nativeEnum(AIProvider).optional(),
});

const adminAnalyticsQuerySchema = analyticsQuerySchema.extend({
  userId: z.string().uuid().optional(),
  subscriptionTier: z.nativeEnum(SubscriptionTier).optional(),
});

// Helper function to get date range
function getDateRange(period: string, startDate?: string, endDate?: string) {
  const end = endDate ? new Date(endDate) : new Date();
  let start: Date;

  if (startDate) {
    start = new Date(startDate);
  } else {
    switch (period) {
      case 'day':
        start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
        break;
      case 'week':
        start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'month':
        start = new Date(end.getFullYear(), end.getMonth() - 1, end.getDate());
        break;
      case 'year':
        start = new Date(end.getFullYear() - 1, end.getMonth(), end.getDate());
        break;
      default:
        start = new Date(end.getFullYear(), end.getMonth() - 1, end.getDate());
    }
  }

  return { start, end };
}

// Helper function to format time series data
function formatTimeSeriesData(data: any[], period: string) {
  const groupedData: { [key: string]: number } = {};

  data.forEach(item => {
    let key: string;
    const date = new Date(item.createdAt);

    switch (period) {
      case 'day':
        key = date.toISOString().split('T')[0]; // YYYY-MM-DD
        break;
      case 'week':
        const weekStart = new Date(date);
        weekStart.setDate(date.getDate() - date.getDay());
        key = weekStart.toISOString().split('T')[0];
        break;
      case 'month':
        key = date.toISOString().slice(0, 7); // YYYY-MM
        break;
      case 'year':
        key = date.getFullYear().toString();
        break;
      default:
        key = date.toISOString().slice(0, 7);
    }

    groupedData[key] = (groupedData[key] || 0) + (item._count?.id || 1);
  });

  return Object.entries(groupedData)
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Get user analytics dashboard
router.get('/dashboard', authenticate, asyncHandler(async (req, res) => {
  const validatedQuery = analyticsQuerySchema.parse(req.query);
  const userId = req.user!.id;
  const { start, end } = getDateRange(validatedQuery.period, validatedQuery.startDate, validatedQuery.endDate);

  // Build where clause
  const where: any = {
    userId,
    createdAt: {
      gte: start,
      lte: end,
    },
  };

  if (validatedQuery.contentType) {
    where.contentType = validatedQuery.contentType;
  }

  if (validatedQuery.aiProvider) {
    where.aiProvider = validatedQuery.aiProvider;
  }

  // Get analytics data
  const [totalGenerations, successfulGenerations, failedGenerations, contentTypeBreakdown, aiProviderBreakdown, timeSeriesData] = await Promise.all([
    // Total content generations
    db.contentGeneration.count({ where }),
    
    // Successful generations
    db.contentGeneration.count({
      where: { ...where, status: 'completed' },
    }),
    
    // Failed generations
    db.contentGeneration.count({
      where: { ...where, status: 'failed' },
    }),
    
    // Content type breakdown
    db.contentGeneration.groupBy({
      by: ['contentType'],
      where,
      _count: { id: true },
    }),
    
    // AI provider breakdown
    db.contentGeneration.groupBy({
      by: ['aiProvider'],
      where,
      _count: { id: true },
    }),
    
    // Time series data for chart
    db.contentGeneration.findMany({
      where,
      select: {
        createdAt: true,
      },
    }),
  ]);

  // Get current month usage stats
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const currentMonthStats = await db.usageStats.findUnique({
    where: {
      userId_month_year: {
        userId,
        month: currentMonth,
        year: currentYear,
      },
    },
  });

  // Get top performing content
  const topContent = await db.contentGeneration.findMany({
    where: {
      userId,
      status: 'completed',
      createdAt: {
        gte: start,
        lte: end,
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      contentType: true,
      title: true,
      createdAt: true,
      wordCount: true,
      aiProvider: true,
    },
  });

  res.json({
    period: validatedQuery.period,
    dateRange: { start, end },
    overview: {
      totalGenerations,
      successfulGenerations,
      failedGenerations,
      successRate: totalGenerations > 0 ? (successfulGenerations / totalGenerations * 100).toFixed(1) : '0',
    },
    currentMonth: {
      generations: currentMonthStats?.contentGenerations || 0,
      tokensUsed: currentMonthStats?.tokensUsed || 0,
      apiCalls: currentMonthStats?.apiCalls || 0,
    },
    breakdowns: {
      contentTypes: contentTypeBreakdown.map(item => ({
        type: item.contentType,
        count: item._count.id,
      })),
      aiProviders: aiProviderBreakdown.map(item => ({
        provider: item.aiProvider,
        count: item._count.id,
      })),
    },
    timeSeries: formatTimeSeriesData(timeSeriesData.map(item => ({ createdAt: item.createdAt })), validatedQuery.period),
    topContent,
  });
}));

// Get detailed content analytics
router.get('/content', authenticate, asyncHandler(async (req, res) => {
  const validatedQuery = analyticsQuerySchema.parse(req.query);
  const userId = req.user!.id;
  const { start, end } = getDateRange(validatedQuery.period, validatedQuery.startDate, validatedQuery.endDate);

  // Build where clause
  const where: any = {
    userId,
    createdAt: {
      gte: start,
      lte: end,
    },
  };

  if (validatedQuery.contentType) {
    where.contentType = validatedQuery.contentType;
  }

  if (validatedQuery.aiProvider) {
    where.aiProvider = validatedQuery.aiProvider;
  }

  // Get content analytics
  const [contentStats, brandVoiceUsage, templateUsage, averageMetrics] = await Promise.all([
    // Content statistics by type
    db.contentGeneration.groupBy({
      by: ['contentType', 'status'],
      where,
      _count: { id: true },
      _avg: {
        wordCount: true,
        tokensUsed: true,
        processingTime: true,
      },
    }),
    
    // Brand voice usage
    db.contentGeneration.groupBy({
      by: ['brandVoiceId'],
      where: { ...where, brandVoiceId: { not: null } },
      _count: { id: true },
    }),
    
    // Template usage
    db.contentGeneration.groupBy({
      by: ['templateId'],
      where: { ...where, templateId: { not: null } },
      _count: { id: true },
    }),
    
    // Average metrics
    db.contentGeneration.aggregate({
      where,
      _avg: {
        wordCount: true,
        tokensUsed: true,
        processingTime: true,
      },
    }),
  ]);

  // Get brand voice details for usage stats
  const brandVoiceIds = brandVoiceUsage.map(item => item.brandVoiceId).filter(Boolean);
  const brandVoices = brandVoiceIds.length > 0 ? await db.brandVoice.findMany({
    where: { id: { in: brandVoiceIds } },
    select: { id: true, name: true },
  }) : [];

  // Get template details for usage stats
  const templateIds = templateUsage.map(item => item.templateId).filter(Boolean);
  const templates = templateIds.length > 0 ? await db.template.findMany({
    where: { id: { in: templateIds } },
    select: { id: true, name: true },
  }) : [];

  res.json({
    period: validatedQuery.period,
    dateRange: { start, end },
    contentStats: contentStats.map(stat => ({
      contentType: stat.contentType,
      status: stat.status,
      count: stat._count.id,
      averageWordCount: stat._avg.wordCount,
      averageTokens: stat._avg.tokensUsed,
      averageProcessingTime: stat._avg.processingTime,
    })),
    brandVoiceUsage: brandVoiceUsage.map(usage => {
      const brandVoice = brandVoices.find(bv => bv.id === usage.brandVoiceId);
      return {
        brandVoiceId: usage.brandVoiceId,
        brandVoiceName: brandVoice?.name || 'Unknown',
        count: usage._count.id,
      };
    }),
    templateUsage: templateUsage.map(usage => {
      const template = templates.find(t => t.id === usage.templateId);
      return {
        templateId: usage.templateId,
        templateName: template?.name || 'Unknown',
        count: usage._count.id,
      };
    }),
    averageMetrics: {
      wordCount: averageMetrics._avg.wordCount,
      tokensUsed: averageMetrics._avg.tokensUsed,
      processingTime: averageMetrics._avg.processingTime,
    },
  });
}));

// Get usage trends
router.get('/trends', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  // Get last 12 months of usage stats
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

  const monthlyStats = await db.usageStats.findMany({
    where: {
      userId,
      createdAt: {
        gte: twelveMonthsAgo,
      },
    },
    orderBy: [{ year: 'asc' }, { month: 'asc' }],
  });

  // Get daily stats for the last 30 days
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const dailyGenerations = await db.contentGeneration.groupBy({
    by: ['createdAt'],
    where: {
      userId,
      createdAt: {
        gte: thirtyDaysAgo,
      },
    },
    _count: { id: true },
  });

  // Format daily data
  const dailyStats = formatTimeSeriesData(
    dailyGenerations.map(item => ({ createdAt: item.createdAt })),
    'day'
  );

  // Calculate growth rates
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear;

  const currentMonthStats = monthlyStats.find(s => s.month === currentMonth && s.year === currentYear);
  const lastMonthStats = monthlyStats.find(s => s.month === lastMonth && s.year === lastMonthYear);

  const monthlyGrowth = lastMonthStats && lastMonthStats.contentGenerations > 0
    ? ((currentMonthStats?.contentGenerations || 0) - lastMonthStats.contentGenerations) / lastMonthStats.contentGenerations * 100
    : 0;

  res.json({
    monthlyTrends: monthlyStats.map(stat => ({
      month: `${stat.year}-${stat.month.toString().padStart(2, '0')}`,
      generations: stat.contentGenerations,
      tokensUsed: stat.tokensUsed,
      apiCalls: stat.apiCalls,
    })),
    dailyTrends: dailyStats,
    growth: {
      monthlyGrowth: monthlyGrowth.toFixed(1),
      currentMonth: currentMonthStats?.contentGenerations || 0,
      lastMonth: lastMonthStats?.contentGenerations || 0,
    },
  });
}));

// Get performance metrics
router.get('/performance', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // Get performance metrics
  const [averageProcessingTime, errorRate, providerPerformance, contentTypePerformance] = await Promise.all([
    // Average processing time
    db.contentGeneration.aggregate({
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo },
        status: 'completed',
      },
      _avg: { processingTime: true },
    }),
    
    // Error rate
    db.contentGeneration.groupBy({
      by: ['status'],
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo },
      },
      _count: { id: true },
    }),
    
    // Provider performance
    db.contentGeneration.groupBy({
      by: ['aiProvider', 'status'],
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo },
      },
      _count: { id: true },
      _avg: { processingTime: true },
    }),
    
    // Content type performance
    db.contentGeneration.groupBy({
      by: ['contentType'],
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo },
        status: 'completed',
      },
      _count: { id: true },
      _avg: {
        processingTime: true,
        wordCount: true,
      },
    }),
  ]);

  // Calculate error rate
  const totalRequests = errorRate.reduce((sum, item) => sum + item._count.id, 0);
  const failedRequests = errorRate.find(item => item.status === 'failed')?._count.id || 0;
  const calculatedErrorRate = totalRequests > 0 ? (failedRequests / totalRequests * 100).toFixed(2) : '0';

  res.json({
    averageProcessingTime: averageProcessingTime._avg.processingTime || 0,
    errorRate: calculatedErrorRate,
    totalRequests,
    providerPerformance: providerPerformance.map(perf => ({
      provider: perf.aiProvider,
      status: perf.status,
      count: perf._count.id,
      averageProcessingTime: perf._avg.processingTime,
    })),
    contentTypePerformance: contentTypePerformance.map(perf => ({
      contentType: perf.contentType,
      count: perf._count.id,
      averageProcessingTime: perf._avg.processingTime,
      averageWordCount: perf._avg.wordCount,
    })),
  });
}));

// Admin analytics routes

// Get platform-wide analytics (admin only)
router.get('/admin/platform', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const validatedQuery = adminAnalyticsQuerySchema.parse(req.query);
  const { start, end } = getDateRange(validatedQuery.period, validatedQuery.startDate, validatedQuery.endDate);

  // Build where clause
  const where: any = {
    createdAt: {
      gte: start,
      lte: end,
    },
  };

  if (validatedQuery.userId) {
    where.userId = validatedQuery.userId;
  }

  if (validatedQuery.contentType) {
    where.contentType = validatedQuery.contentType;
  }

  if (validatedQuery.aiProvider) {
    where.aiProvider = validatedQuery.aiProvider;
  }

  // Get platform analytics
  const [totalUsers, activeUsers, totalGenerations, subscriptionBreakdown, contentTypeBreakdown, aiProviderBreakdown] = await Promise.all([
    // Total users
    db.user.count(),
    
    // Active users (generated content in the period)
    db.user.count({
      where: {
        contentGenerations: {
          some: {
            createdAt: {
              gte: start,
              lte: end,
            },
          },
        },
      },
    }),
    
    // Total content generations
    db.contentGeneration.count({ where }),
    
    // Subscription tier breakdown
    db.user.groupBy({
      by: ['subscriptionTier'],
      _count: { id: true },
    }),
    
    // Content type breakdown
    db.contentGeneration.groupBy({
      by: ['contentType'],
      where,
      _count: { id: true },
    }),
    
    // AI provider breakdown
    db.contentGeneration.groupBy({
      by: ['aiProvider'],
      where,
      _count: { id: true },
    }),
  ]);

  // Get revenue data (if subscription tier filtering is applied)
  let revenueData = null;
  if (validatedQuery.subscriptionTier) {
    const userCount = await db.user.count({
      where: { subscriptionTier: validatedQuery.subscriptionTier },
    });
    
    // Estimate revenue based on subscription tiers (this would be more accurate with actual Stripe data)
    const tierPricing = {
      [SubscriptionTier.FREE]: 0,
      [SubscriptionTier.BASIC]: 29,
      [SubscriptionTier.PRO]: 99,
      [SubscriptionTier.ENTERPRISE]: 299,
    };
    
    revenueData = {
      tier: validatedQuery.subscriptionTier,
      userCount,
      estimatedMonthlyRevenue: userCount * tierPricing[validatedQuery.subscriptionTier],
    };
  }

  res.json({
    period: validatedQuery.period,
    dateRange: { start, end },
    overview: {
      totalUsers,
      activeUsers,
      totalGenerations,
      averageGenerationsPerUser: activeUsers > 0 ? (totalGenerations / activeUsers).toFixed(1) : '0',
    },
    subscriptionBreakdown: subscriptionBreakdown.map(item => ({
      tier: item.subscriptionTier,
      count: item._count.id,
    })),
    contentTypeBreakdown: contentTypeBreakdown.map(item => ({
      type: item.contentType,
      count: item._count.id,
    })),
    aiProviderBreakdown: aiProviderBreakdown.map(item => ({
      provider: item.aiProvider,
      count: item._count.id,
    })),
    revenueData,
  });
}));

// Get user analytics (admin only)
router.get('/admin/users', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const validatedQuery = adminAnalyticsQuerySchema.parse(req.query);
  const { start, end } = getDateRange(validatedQuery.period, validatedQuery.startDate, validatedQuery.endDate);

  // Get top users by content generation
  const topUsers = await db.user.findMany({
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      subscriptionTier: true,
      createdAt: true,
      _count: {
        select: {
          contentGenerations: {
            where: {
              createdAt: {
                gte: start,
                lte: end,
              },
            },
          },
        },
      },
    },
    orderBy: {
      contentGenerations: {
        _count: 'desc',
      },
    },
    take: 20,
  });

  // Get user growth over time
  const userGrowth = await db.user.groupBy({
    by: ['createdAt'],
    where: {
      createdAt: {
        gte: start,
        lte: end,
      },
    },
    _count: { id: true },
  });

  res.json({
    period: validatedQuery.period,
    dateRange: { start, end },
    topUsers: topUsers.map(user => ({
      id: user.id,
      email: user.email,
      name: `${user.firstName} ${user.lastName}`.trim(),
      subscriptionTier: user.subscriptionTier,
      joinedAt: user.createdAt,
      generationsInPeriod: user._count.contentGenerations,
    })),
    userGrowth: formatTimeSeriesData(
      userGrowth.map(item => ({ createdAt: item.createdAt })),
      validatedQuery.period
    ),
  });
}));

export { router as analyticsRoutes };
export default router;