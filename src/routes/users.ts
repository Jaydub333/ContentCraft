import express from 'express';
import { z } from 'zod';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { authenticate, adminOnly } from '@/middleware/auth';
import { loggerHelpers } from '@/utils/logger';
import { UserRole, SubscriptionTier } from '@prisma/client';

const router = express.Router();

// Validation schemas
const updateProfileSchema = z.object({
  firstName: z.string().min(1, 'First name is required').optional(),
  lastName: z.string().min(1, 'Last name is required').optional(),
  company: z.string().optional(),
});

const updateUserSchema = z.object({
  firstName: z.string().min(1, 'First name is required').optional(),
  lastName: z.string().min(1, 'Last name is required').optional(),
  company: z.string().optional(),
  role: z.nativeEnum(UserRole).optional(),
  subscriptionTier: z.nativeEnum(SubscriptionTier).optional(),
  isActive: z.boolean().optional(),
});

const listUsersSchema = z.object({
  page: z.string().transform(Number).pipe(z.number().min(1)).default('1'),
  limit: z.string().transform(Number).pipe(z.number().min(1).max(100)).default('20'),
  search: z.string().optional(),
  role: z.nativeEnum(UserRole).optional(),
  subscriptionTier: z.nativeEnum(SubscriptionTier).optional(),
  isActive: z.string().transform(val => val === 'true').optional(),
});

// Get current user profile
router.get('/profile', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      company: true,
      role: true,
      subscriptionTier: true,
      isActive: true,
      emailVerified: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  res.json({ user });
}));

// Update current user profile
router.put('/profile', authenticate, asyncHandler(async (req, res) => {
  const validatedData = updateProfileSchema.parse(req.body);
  const userId = req.user!.id;

  const updatedUser = await db.user.update({
    where: { id: userId },
    data: validatedData,
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      company: true,
      role: true,
      subscriptionTier: true,
      isActive: true,
      emailVerified: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  // Clear user cache
  await cache.del(`user:${userId}`);

  // Log profile update
  loggerHelpers.logBusiness('profile_updated', userId, validatedData);

  res.json({
    message: 'Profile updated successfully',
    user: updatedUser,
  });
}));

// Get user statistics
router.get('/stats', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  // Get current month stats
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const [currentMonthStats, allTimeStats, brandVoicesCount, templatesCount] = await Promise.all([
    // Current month usage
    db.usageStats.findUnique({
      where: {
        userId_month_year: {
          userId,
          month: currentMonth,
          year: currentYear,
        },
      },
    }),
    
    // All-time content generations
    db.contentGeneration.count({
      where: { userId },
    }),
    
    // Brand voices count
    db.brandVoice.count({
      where: { userId },
    }),
    
    // User templates count
    db.template.count({
      where: { userId },
    }),
  ]);

  // Get last 6 months usage for chart
  const monthlyStats = await db.usageStats.findMany({
    where: {
      userId,
      year: currentYear,
      month: {
        gte: Math.max(1, currentMonth - 5),
        lte: currentMonth,
      },
    },
    orderBy: { month: 'asc' },
  });

  res.json({
    currentMonth: currentMonthStats || {
      contentGenerations: 0,
      tokensUsed: 0,
      apiCalls: 0,
    },
    allTime: {
      contentGenerations: allTimeStats,
      brandVoices: brandVoicesCount,
      templates: templatesCount,
    },
    monthlyUsage: monthlyStats,
  });
}));

// Delete user account
router.delete('/account', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  // Delete user and all related data (cascade delete)
  await db.user.delete({
    where: { id: userId },
  });

  // Clear user cache
  await cache.del(`user:${userId}`);

  // Log account deletion
  loggerHelpers.logBusiness('account_deleted', userId, {
    email: req.user!.email,
    subscriptionTier: req.user!.subscriptionTier,
  });

  loggerHelpers.logSecurity('account_deletion', 'medium', {
    userId,
    email: req.user!.email,
    ip: req.ip,
  });

  res.json({ message: 'Account deleted successfully' });
}));

// Admin routes

// List all users (admin only)
router.get('/', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const validatedQuery = listUsersSchema.parse(req.query);
  const skip = (validatedQuery.page - 1) * validatedQuery.limit;

  // Build where clause
  const where: any = {};
  
  if (validatedQuery.search) {
    where.OR = [
      { email: { contains: validatedQuery.search, mode: 'insensitive' } },
      { firstName: { contains: validatedQuery.search, mode: 'insensitive' } },
      { lastName: { contains: validatedQuery.search, mode: 'insensitive' } },
      { company: { contains: validatedQuery.search, mode: 'insensitive' } },
    ];
  }

  if (validatedQuery.role) {
    where.role = validatedQuery.role;
  }

  if (validatedQuery.subscriptionTier) {
    where.subscriptionTier = validatedQuery.subscriptionTier;
  }

  if (validatedQuery.isActive !== undefined) {
    where.isActive = validatedQuery.isActive;
  }

  // Get users with pagination
  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        company: true,
        role: true,
        subscriptionTier: true,
        isActive: true,
        emailVerified: true,
        lastLoginAt: true,
        createdAt: true,
        _count: {
          select: {
            contentGenerations: true,
            brandVoices: true,
            templates: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: validatedQuery.limit,
    }),
    db.user.count({ where }),
  ]);

  const totalPages = Math.ceil(total / validatedQuery.limit);

  res.json({
    users,
    pagination: {
      page: validatedQuery.page,
      limit: validatedQuery.limit,
      total,
      totalPages,
      hasNext: validatedQuery.page < totalPages,
      hasPrev: validatedQuery.page > 1,
    },
  });
}));

// Get specific user (admin only)
router.get('/:id', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      company: true,
      role: true,
      subscriptionTier: true,
      isActive: true,
      emailVerified: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          contentGenerations: true,
          brandVoices: true,
          templates: true,
          usageStats: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  // Get recent activity
  const recentActivity = await db.contentGeneration.findMany({
    where: { userId: id },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      contentType: true,
      status: true,
      createdAt: true,
    },
  });

  res.json({
    user,
    recentActivity,
  });
}));

// Update user (admin only)
router.put('/:id', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateUserSchema.parse(req.body);

  // Check if user exists
  const existingUser = await db.user.findUnique({
    where: { id },
  });

  if (!existingUser) {
    throw new AppError('User not found', 404);
  }

  // Update user
  const updatedUser = await db.user.update({
    where: { id },
    data: validatedData,
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      company: true,
      role: true,
      subscriptionTier: true,
      isActive: true,
      emailVerified: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  // Clear user cache
  await cache.del(`user:${id}`);

  // Log admin action
  loggerHelpers.logSecurity('admin_user_update', 'medium', {
    adminId: req.user!.id,
    targetUserId: id,
    changes: validatedData,
    ip: req.ip,
  });

  res.json({
    message: 'User updated successfully',
    user: updatedUser,
  });
}));

// Deactivate user (admin only)
router.post('/:id/deactivate', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Check if user exists
  const existingUser = await db.user.findUnique({
    where: { id },
  });

  if (!existingUser) {
    throw new AppError('User not found', 404);
  }

  if (!existingUser.isActive) {
    throw new AppError('User is already deactivated', 400);
  }

  // Deactivate user
  await db.user.update({
    where: { id },
    data: { isActive: false },
  });

  // Clear user cache and invalidate tokens
  await cache.del(`user:${id}`);
  await db.refreshToken.deleteMany({
    where: { userId: id },
  });

  // Log admin action
  loggerHelpers.logSecurity('admin_user_deactivation', 'high', {
    adminId: req.user!.id,
    targetUserId: id,
    targetEmail: existingUser.email,
    ip: req.ip,
  });

  res.json({ message: 'User deactivated successfully' });
}));

// Reactivate user (admin only)
router.post('/:id/reactivate', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Check if user exists
  const existingUser = await db.user.findUnique({
    where: { id },
  });

  if (!existingUser) {
    throw new AppError('User not found', 404);
  }

  if (existingUser.isActive) {
    throw new AppError('User is already active', 400);
  }

  // Reactivate user
  await db.user.update({
    where: { id },
    data: { isActive: true },
  });

  // Clear user cache
  await cache.del(`user:${id}`);

  // Log admin action
  loggerHelpers.logSecurity('admin_user_reactivation', 'medium', {
    adminId: req.user!.id,
    targetUserId: id,
    targetEmail: existingUser.email,
    ip: req.ip,
  });

  res.json({ message: 'User reactivated successfully' });
}));

export { router as userRoutes };
export default router;