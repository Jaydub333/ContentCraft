import express from 'express';
import { z } from 'zod';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { authenticate, adminOnly } from '@/middleware/auth';
import { loggerHelpers } from '@/utils/logger';
import { ContentType } from '@prisma/client';

const router = express.Router();

// Validation schemas
const createTemplateSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name must be less than 100 characters'),
  description: z.string().optional(),
  contentType: z.nativeEnum(ContentType),
  prompt: z.string().min(10, 'Prompt must be at least 10 characters').max(2000, 'Prompt must be less than 2000 characters'),
  variables: z.array(z.object({
    name: z.string().min(1, 'Variable name is required'),
    description: z.string().optional(),
    required: z.boolean().default(true),
    defaultValue: z.string().optional(),
  })).max(20, 'Maximum 20 variables allowed').optional(),
  tags: z.array(z.string()).max(10, 'Maximum 10 tags allowed').optional(),
  isPublic: z.boolean().default(false),
  category: z.string().optional(),
});

const updateTemplateSchema = createTemplateSchema.partial();

const listTemplatesSchema = z.object({
  page: z.string().transform(Number).pipe(z.number().min(1)).default('1'),
  limit: z.string().transform(Number).pipe(z.number().min(1).max(50)).default('20'),
  search: z.string().optional(),
  contentType: z.nativeEnum(ContentType).optional(),
  category: z.string().optional(),
  isPublic: z.string().transform(val => val === 'true').optional(),
  tags: z.string().optional(), // Comma-separated tags
});

const useTemplateSchema = z.object({
  variables: z.record(z.string()).optional(),
  brandVoiceId: z.string().uuid().optional(),
  aiProvider: z.enum(['openai', 'anthropic']).default('openai'),
});

// Get all templates (public + user's private)
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const validatedQuery = listTemplatesSchema.parse(req.query);
  const userId = req.user!.id;
  const skip = (validatedQuery.page - 1) * validatedQuery.limit;

  // Build where clause
  const where: any = {
    OR: [
      { isPublic: true },
      { userId },
    ],
  };
  
  if (validatedQuery.search) {
    where.AND = [
      {
        OR: [
          { name: { contains: validatedQuery.search, mode: 'insensitive' } },
          { description: { contains: validatedQuery.search, mode: 'insensitive' } },
          { category: { contains: validatedQuery.search, mode: 'insensitive' } },
        ],
      },
    ];
  }

  if (validatedQuery.contentType) {
    where.contentType = validatedQuery.contentType;
  }

  if (validatedQuery.category) {
    where.category = { contains: validatedQuery.category, mode: 'insensitive' };
  }

  if (validatedQuery.isPublic !== undefined) {
    where.isPublic = validatedQuery.isPublic;
    // If filtering by public only, remove user filter
    if (validatedQuery.isPublic) {
      delete where.OR;
    }
  }

  if (validatedQuery.tags) {
    const tags = validatedQuery.tags.split(',').map(tag => tag.trim());
    where.tags = {
      hasSome: tags,
    };
  }

  // Get templates with pagination
  const [templates, total] = await Promise.all([
    db.template.findMany({
      where,
      orderBy: [{ isPublic: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: validatedQuery.limit,
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        _count: {
          select: {
            contentGenerations: true,
          },
        },
      },
    }),
    db.template.count({ where }),
  ]);

  const totalPages = Math.ceil(total / validatedQuery.limit);

  res.json({
    templates,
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

// Get specific template
router.get('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const template = await db.template.findFirst({
    where: {
      id,
      OR: [
        { isPublic: true },
        { userId },
      ],
    },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  if (!template) {
    throw new AppError('Template not found', 404);
  }

  res.json({ template });
}));

// Create new template
router.post('/', authenticate, asyncHandler(async (req, res) => {
  const validatedData = createTemplateSchema.parse(req.body);
  const userId = req.user!.id;

  // Create template
  const template = await db.template.create({
    data: {
      ...validatedData,
      userId,
    },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  // Clear templates cache
  await cache.del('templates:public');
  await cache.del(`templates:user:${userId}`);

  // Log template creation
  loggerHelpers.logBusiness('template_created', userId, {
    templateId: template.id,
    name: template.name,
    contentType: template.contentType,
    isPublic: template.isPublic,
  });

  res.status(201).json({
    message: 'Template created successfully',
    template,
  });
}));

// Update template
router.put('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateTemplateSchema.parse(req.body);
  const userId = req.user!.id;

  // Check if template exists and belongs to user
  const existingTemplate = await db.template.findFirst({
    where: { id, userId },
  });

  if (!existingTemplate) {
    throw new AppError('Template not found or you do not have permission to edit it', 404);
  }

  // Update template
  const updatedTemplate = await db.template.update({
    where: { id },
    data: validatedData,
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  // Clear templates cache
  await cache.del('templates:public');
  await cache.del(`templates:user:${userId}`);

  // Log template update
  loggerHelpers.logBusiness('template_updated', userId, {
    templateId: id,
    changes: validatedData,
  });

  res.json({
    message: 'Template updated successfully',
    template: updatedTemplate,
  });
}));

// Delete template
router.delete('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if template exists and belongs to user
  const existingTemplate = await db.template.findFirst({
    where: { id, userId },
  });

  if (!existingTemplate) {
    throw new AppError('Template not found or you do not have permission to delete it', 404);
  }

  // Check if template is being used in content generations
  const usageCount = await db.contentGeneration.count({
    where: { templateId: id },
  });

  if (usageCount > 0) {
    throw new AppError(
      'Cannot delete template that has been used in content generations. Consider making it private instead.',
      400
    );
  }

  // Delete template
  await db.template.delete({
    where: { id },
  });

  // Clear templates cache
  await cache.del('templates:public');
  await cache.del(`templates:user:${userId}`);

  // Log template deletion
  loggerHelpers.logBusiness('template_deleted', userId, {
    templateId: id,
    name: existingTemplate.name,
  });

  res.json({ message: 'Template deleted successfully' });
}));

// Use template to generate content
router.post('/:id/use', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = useTemplateSchema.parse(req.body);
  const userId = req.user!.id;

  // Check if template exists and is accessible
  const template = await db.template.findFirst({
    where: {
      id,
      OR: [
        { isPublic: true },
        { userId },
      ],
    },
  });

  if (!template) {
    throw new AppError('Template not found', 404);
  }

  // Get brand voice if specified
  let brandVoice = null;
  if (validatedData.brandVoiceId) {
    brandVoice = await db.brandVoice.findFirst({
      where: {
        id: validatedData.brandVoiceId,
        userId,
      },
    });

    if (!brandVoice) {
      throw new AppError('Brand voice not found', 404);
    }
  }

  // Replace variables in prompt
  let processedPrompt = template.prompt;
  if (validatedData.variables && template.variables) {
    template.variables.forEach((variable: any) => {
      const value = validatedData.variables![variable.name] || variable.defaultValue || '';
      const placeholder = `{{${variable.name}}}`;
      processedPrompt = processedPrompt.replace(new RegExp(placeholder, 'g'), value);
    });
  }

  // Import AI service dynamically to avoid circular dependencies
  const { aiService } = await import('@/services/aiService');

  try {
    // Generate content using AI service
    const result = await aiService.generateContent({
      contentType: template.contentType,
      prompt: processedPrompt,
      brandVoice: brandVoice || undefined,
      aiProvider: validatedData.aiProvider,
      userId,
      templateId: id,
    });

    // Log template usage
    loggerHelpers.logBusiness('template_used', userId, {
      templateId: id,
      templateName: template.name,
      contentType: template.contentType,
      aiProvider: validatedData.aiProvider,
      brandVoiceId: validatedData.brandVoiceId,
    });

    res.json({
      message: 'Content generated successfully using template',
      content: result,
      template: {
        id: template.id,
        name: template.name,
        contentType: template.contentType,
      },
    });
  } catch (error) {
    loggerHelpers.logError('Template content generation failed', error as Error, {
      userId,
      templateId: id,
      aiProvider: validatedData.aiProvider,
    });
    throw error;
  }
}));

// Duplicate template
router.post('/:id/duplicate', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if template exists and is accessible
  const existingTemplate = await db.template.findFirst({
    where: {
      id,
      OR: [
        { isPublic: true },
        { userId },
      ],
    },
  });

  if (!existingTemplate) {
    throw new AppError('Template not found', 404);
  }

  // Create duplicate with modified name
  const duplicatedTemplate = await db.template.create({
    data: {
      name: `${existingTemplate.name} (Copy)`,
      description: existingTemplate.description,
      contentType: existingTemplate.contentType,
      prompt: existingTemplate.prompt,
      variables: existingTemplate.variables,
      tags: existingTemplate.tags,
      category: existingTemplate.category,
      isPublic: false, // Duplicates are always private
      userId,
    },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: {
          contentGenerations: true,
        },
      },
    },
  });

  // Clear templates cache
  await cache.del(`templates:user:${userId}`);

  // Log template duplication
  loggerHelpers.logBusiness('template_duplicated', userId, {
    originalId: id,
    duplicateId: duplicatedTemplate.id,
    originalName: existingTemplate.name,
    duplicateName: duplicatedTemplate.name,
  });

  res.status(201).json({
    message: 'Template duplicated successfully',
    template: duplicatedTemplate,
  });
}));

// Get template analytics
router.get('/:id/analytics', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if template exists and belongs to user
  const existingTemplate = await db.template.findFirst({
    where: { id, userId },
  });

  if (!existingTemplate) {
    throw new AppError('Template not found or you do not have permission to view analytics', 404);
  }

  // Get usage statistics
  const [totalUsage, recentUsage, userBreakdown] = await Promise.all([
    // Total content generations
    db.contentGeneration.count({
      where: { templateId: id },
    }),
    
    // Recent usage (last 30 days)
    db.contentGeneration.count({
      where: {
        templateId: id,
        createdAt: {
          gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        },
      },
    }),
    
    // User breakdown (if public template)
    existingTemplate.isPublic ? db.contentGeneration.groupBy({
      by: ['userId'],
      where: { templateId: id },
      _count: {
        id: true,
      },
      take: 10,
    }) : [],
  ]);

  // Get monthly usage for the last 6 months
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const monthlyUsage = await db.contentGeneration.groupBy({
    by: ['createdAt'],
    where: {
      templateId: id,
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
    template: {
      id: existingTemplate.id,
      name: existingTemplate.name,
      isPublic: existingTemplate.isPublic,
    },
    analytics: {
      totalUsage,
      recentUsage,
      uniqueUsers: userBreakdown.length,
      monthlyUsage: monthlyStats,
      topUsers: existingTemplate.isPublic ? userBreakdown.slice(0, 5) : [],
    },
  });
}));

// Admin routes

// Get all templates (admin only)
router.get('/admin/all', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const validatedQuery = listTemplatesSchema.parse(req.query);
  const skip = (validatedQuery.page - 1) * validatedQuery.limit;

  // Build where clause (no user restriction for admin)
  const where: any = {};
  
  if (validatedQuery.search) {
    where.OR = [
      { name: { contains: validatedQuery.search, mode: 'insensitive' } },
      { description: { contains: validatedQuery.search, mode: 'insensitive' } },
      { category: { contains: validatedQuery.search, mode: 'insensitive' } },
    ];
  }

  if (validatedQuery.contentType) {
    where.contentType = validatedQuery.contentType;
  }

  if (validatedQuery.category) {
    where.category = { contains: validatedQuery.category, mode: 'insensitive' };
  }

  if (validatedQuery.isPublic !== undefined) {
    where.isPublic = validatedQuery.isPublic;
  }

  // Get templates with pagination
  const [templates, total] = await Promise.all([
    db.template.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: validatedQuery.limit,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
        _count: {
          select: {
            contentGenerations: true,
          },
        },
      },
    }),
    db.template.count({ where }),
  ]);

  const totalPages = Math.ceil(total / validatedQuery.limit);

  res.json({
    templates,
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

// Toggle template public status (admin only)
router.post('/:id/toggle-public', authenticate, adminOnly, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const existingTemplate = await db.template.findUnique({
    where: { id },
  });

  if (!existingTemplate) {
    throw new AppError('Template not found', 404);
  }

  const updatedTemplate = await db.template.update({
    where: { id },
    data: { isPublic: !existingTemplate.isPublic },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
    },
  });

  // Clear templates cache
  await cache.del('templates:public');

  // Log admin action
  loggerHelpers.logSecurity('admin_template_visibility_change', 'medium', {
    adminId: req.user!.id,
    templateId: id,
    templateName: existingTemplate.name,
    newStatus: updatedTemplate.isPublic ? 'public' : 'private',
    ip: req.ip,
  });

  res.json({
    message: `Template ${updatedTemplate.isPublic ? 'made public' : 'made private'} successfully`,
    template: updatedTemplate,
  });
}));

export { router as templateRoutes };
export default router;