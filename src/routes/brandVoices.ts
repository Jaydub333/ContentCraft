import express from 'express';
import { z } from 'zod';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { authenticate } from '@/middleware/auth';
import { loggerHelpers } from '@/utils/logger';

const router = express.Router();

// Validation schemas
const createBrandVoiceSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name must be less than 100 characters'),
  description: z.string().optional(),
  tone: z.string().min(1, 'Tone is required').max(50, 'Tone must be less than 50 characters'),
  style: z.string().min(1, 'Style is required').max(50, 'Style must be less than 50 characters'),
  audience: z.string().min(1, 'Audience is required').max(100, 'Audience must be less than 100 characters'),
  keywords: z.array(z.string()).max(20, 'Maximum 20 keywords allowed').optional(),
  avoidWords: z.array(z.string()).max(20, 'Maximum 20 avoid words allowed').optional(),
  examples: z.array(z.string()).max(5, 'Maximum 5 examples allowed').optional(),
  isDefault: z.boolean().default(false),
});

const updateBrandVoiceSchema = createBrandVoiceSchema.partial();

const listBrandVoicesSchema = z.object({
  page: z.string().transform(Number).pipe(z.number().min(1)).default('1'),
  limit: z.string().transform(Number).pipe(z.number().min(1).max(50)).default('20'),
  search: z.string().optional(),
  tone: z.string().optional(),
  style: z.string().optional(),
});

// Get all brand voices for user
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const validatedQuery = listBrandVoicesSchema.parse(req.query);
  const userId = req.user!.id;
  const skip = (validatedQuery.page - 1) * validatedQuery.limit;

  // Build where clause
  const where: any = { userId };
  
  if (validatedQuery.search) {
    where.OR = [
      { name: { contains: validatedQuery.search, mode: 'insensitive' } },
      { description: { contains: validatedQuery.search, mode: 'insensitive' } },
      { tone: { contains: validatedQuery.search, mode: 'insensitive' } },
      { style: { contains: validatedQuery.search, mode: 'insensitive' } },
      { audience: { contains: validatedQuery.search, mode: 'insensitive' } },
    ];
  }

  if (validatedQuery.tone) {
    where.tone = { contains: validatedQuery.tone, mode: 'insensitive' };
  }

  if (validatedQuery.style) {
    where.style = { contains: validatedQuery.style, mode: 'insensitive' };
  }

  // Get brand voices with pagination
  const [brandVoices, total] = await Promise.all([
    db.brandVoice.findMany({
      where,
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: validatedQuery.limit,
      include: {
        _count: {
          select: {
            contentGenerations: true,
          },
        },
      },
    }),
    db.brandVoice.count({ where }),
  ]);

  const totalPages = Math.ceil(total / validatedQuery.limit);

  res.json({
    brandVoices,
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

// Get specific brand voice
router.get('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const brandVoice = await db.brandVoice.findFirst({
    where: { id, userId },
    include: {
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  if (!brandVoice) {
    throw new AppError('Brand voice not found', 404);
  }

  res.json({ brandVoice });
}));

// Create new brand voice
router.post('/', authenticate, asyncHandler(async (req, res) => {
  const validatedData = createBrandVoiceSchema.parse(req.body);
  const userId = req.user!.id;

  // Check if user already has a default brand voice when creating a new default
  if (validatedData.isDefault) {
    const existingDefault = await db.brandVoice.findFirst({
      where: { userId, isDefault: true },
    });

    if (existingDefault) {
      // Update existing default to false
      await db.brandVoice.update({
        where: { id: existingDefault.id },
        data: { isDefault: false },
      });
    }
  }

  // Create brand voice
  const brandVoice = await db.brandVoice.create({
    data: {
      ...validatedData,
      userId,
    },
    include: {
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  // Clear user's brand voices cache
  await cache.del(`brand_voices:${userId}`);

  // Log brand voice creation
  loggerHelpers.logBusiness('brand_voice_created', userId, {
    brandVoiceId: brandVoice.id,
    name: brandVoice.name,
    tone: brandVoice.tone,
    style: brandVoice.style,
    isDefault: brandVoice.isDefault,
  });

  res.status(201).json({
    message: 'Brand voice created successfully',
    brandVoice,
  });
}));

// Update brand voice
router.put('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateBrandVoiceSchema.parse(req.body);
  const userId = req.user!.id;

  // Check if brand voice exists and belongs to user
  const existingBrandVoice = await db.brandVoice.findFirst({
    where: { id, userId },
  });

  if (!existingBrandVoice) {
    throw new AppError('Brand voice not found', 404);
  }

  // Handle default brand voice logic
  if (validatedData.isDefault && !existingBrandVoice.isDefault) {
    // Remove default from other brand voices
    await db.brandVoice.updateMany({
      where: { userId, isDefault: true },
      data: { isDefault: false },
    });
  }

  // Update brand voice
  const updatedBrandVoice = await db.brandVoice.update({
    where: { id },
    data: validatedData,
    include: {
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  // Clear user's brand voices cache
  await cache.del(`brand_voices:${userId}`);

  // Log brand voice update
  loggerHelpers.logBusiness('brand_voice_updated', userId, {
    brandVoiceId: id,
    changes: validatedData,
  });

  res.json({
    message: 'Brand voice updated successfully',
    brandVoice: updatedBrandVoice,
  });
}));

// Delete brand voice
router.delete('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if brand voice exists and belongs to user
  const existingBrandVoice = await db.brandVoice.findFirst({
    where: { id, userId },
  });

  if (!existingBrandVoice) {
    throw new AppError('Brand voice not found', 404);
  }

  // Check if brand voice is being used in content generations
  const usageCount = await db.contentGeneration.count({
    where: { brandVoiceId: id },
  });

  if (usageCount > 0) {
    throw new AppError(
      'Cannot delete brand voice that has been used in content generations. Consider archiving instead.',
      400
    );
  }

  // Delete brand voice
  await db.brandVoice.delete({
    where: { id },
  });

  // Clear user's brand voices cache
  await cache.del(`brand_voices:${userId}`);

  // Log brand voice deletion
  loggerHelpers.logBusiness('brand_voice_deleted', userId, {
    brandVoiceId: id,
    name: existingBrandVoice.name,
  });

  res.json({ message: 'Brand voice deleted successfully' });
}));

// Set brand voice as default
router.post('/:id/set-default', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if brand voice exists and belongs to user
  const existingBrandVoice = await db.brandVoice.findFirst({
    where: { id, userId },
  });

  if (!existingBrandVoice) {
    throw new AppError('Brand voice not found', 404);
  }

  if (existingBrandVoice.isDefault) {
    throw new AppError('Brand voice is already set as default', 400);
  }

  // Remove default from other brand voices and set this one as default
  await db.$transaction([
    db.brandVoice.updateMany({
      where: { userId, isDefault: true },
      data: { isDefault: false },
    }),
    db.brandVoice.update({
      where: { id },
      data: { isDefault: true },
    }),
  ]);

  // Clear user's brand voices cache
  await cache.del(`brand_voices:${userId}`);

  // Log default brand voice change
  loggerHelpers.logBusiness('brand_voice_set_default', userId, {
    brandVoiceId: id,
    name: existingBrandVoice.name,
  });

  res.json({ message: 'Brand voice set as default successfully' });
}));

// Duplicate brand voice
router.post('/:id/duplicate', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if brand voice exists and belongs to user
  const existingBrandVoice = await db.brandVoice.findFirst({
    where: { id, userId },
  });

  if (!existingBrandVoice) {
    throw new AppError('Brand voice not found', 404);
  }

  // Create duplicate with modified name
  const duplicatedBrandVoice = await db.brandVoice.create({
    data: {
      name: `${existingBrandVoice.name} (Copy)`,
      description: existingBrandVoice.description,
      tone: existingBrandVoice.tone,
      style: existingBrandVoice.style,
      audience: existingBrandVoice.audience,
      keywords: existingBrandVoice.keywords,
      avoidWords: existingBrandVoice.avoidWords,
      examples: existingBrandVoice.examples,
      isDefault: false, // Duplicates are never default
      userId,
    },
    include: {
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  // Clear user's brand voices cache
  await cache.del(`brand_voices:${userId}`);

  // Log brand voice duplication
  loggerHelpers.logBusiness('brand_voice_duplicated', userId, {
    originalId: id,
    duplicateId: duplicatedBrandVoice.id,
    originalName: existingBrandVoice.name,
    duplicateName: duplicatedBrandVoice.name,
  });

  res.status(201).json({
    message: 'Brand voice duplicated successfully',
    brandVoice: duplicatedBrandVoice,
  });
}));

// Get brand voice usage analytics
router.get('/:id/analytics', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if brand voice exists and belongs to user
  const existingBrandVoice = await db.brandVoice.findFirst({
    where: { id, userId },
  });

  if (!existingBrandVoice) {
    throw new AppError('Brand voice not found', 404);
  }

  // Get usage statistics
  const [totalGenerations, recentGenerations, contentTypeBreakdown] = await Promise.all([
    // Total content generations
    db.contentGeneration.count({
      where: { brandVoiceId: id },
    }),
    
    // Recent generations (last 30 days)
    db.contentGeneration.count({
      where: {
        brandVoiceId: id,
        createdAt: {
          gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        },
      },
    }),
    
    // Content type breakdown
    db.contentGeneration.groupBy({
      by: ['contentType'],
      where: { brandVoiceId: id },
      _count: {
        id: true,
      },
    }),
  ]);

  // Get monthly usage for the last 6 months
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const monthlyUsage = await db.contentGeneration.groupBy({
    by: ['createdAt'],
    where: {
      brandVoiceId: id,
      createdAt: {
        gte: sixMonthsAgo,
      },
    },
    _count: {
      id: true,
    },
  });

  // Process monthly data
  const monthlyStats = monthlyUsage.reduce((acc: any, item) => {
    const month = new Date(item.createdAt).toISOString().slice(0, 7); // YYYY-MM format
    acc[month] = (acc[month] || 0) + item._count.id;
    return acc;
  }, {});

  res.json({
    brandVoice: {
      id: existingBrandVoice.id,
      name: existingBrandVoice.name,
    },
    analytics: {
      totalGenerations,
      recentGenerations,
      contentTypeBreakdown: contentTypeBreakdown.map(item => ({
        contentType: item.contentType,
        count: item._count.id,
      })),
      monthlyUsage: monthlyStats,
    },
  });
}));

export { router as brandVoiceRoutes };
export default router;