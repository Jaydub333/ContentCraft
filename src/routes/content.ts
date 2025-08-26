import express from 'express';
import { z } from 'zod';
import { db } from '../config/database';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { authenticate, contentGenerationRateLimit } from '../middleware/auth';
import { aiService } from '../services/aiService';
import { loggerHelpers } from '../utils/logger';
import { ContentType, AIProvider, GenerationStatus } from '@prisma/client';

const router = express.Router();

// Validation schemas for public demo
const publicGenerateSchema = z.object({
  prompt: z.string().min(10, 'Prompt must be at least 10 characters'),
  contentType: z.string().default('blog-post'),
  tone: z.string().default('professional'),
  length: z.string().default('medium'),
});

// Validation schemas
const generateContentSchema = z.object({
  prompt: z.string().min(10, 'Prompt must be at least 10 characters'),
  contentType: z.nativeEnum(ContentType),
  brandVoiceId: z.string().optional(),
  templateId: z.string().optional(),
  config: z.object({
    provider: z.nativeEnum(AIProvider).optional(),
    model: z.string().optional(),
    maxTokens: z.number().min(1).max(4000).optional(),
    temperature: z.number().min(0).max(2).optional(),
  }).optional(),
});

const updateContentSchema = z.object({
  generatedContent: z.string().min(1, 'Content cannot be empty'),
});

const listContentSchema = z.object({
  page: z.string().transform(Number).pipe(z.number().min(1)).default('1'),
  limit: z.string().transform(Number).pipe(z.number().min(1).max(100)).default('20'),
  contentType: z.nativeEnum(ContentType).optional(),
  search: z.string().optional(),
});

// Generate new content
router.post('/generate', 
  authenticate, 
  contentGenerationRateLimit,
  asyncHandler(async (req, res) => {
    const validatedData = generateContentSchema.parse(req.body);
    const userId = req.user!.id;

    // Validate AI configuration if provided
    if (validatedData.config && !aiService.validateConfig(validatedData.config)) {
      throw new AppError('Invalid AI configuration', 400);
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

    // Get template if specified
    let template = null;
    if (validatedData.templateId) {
      template = await db.template.findFirst({
        where: {
          id: validatedData.templateId,
          OR: [
            { userId },
            { isPublic: true },
            { isSystem: true },
          ],
        },
      });

      if (!template) {
        throw new AppError('Template not found', 404);
      }

      // Increment template usage count
      await db.template.update({
        where: { id: template.id },
        data: { usageCount: { increment: 1 } },
      });
    }

    // Create initial content generation record
    const contentGeneration = await db.contentGeneration.create({
      data: {
        userId,
        brandVoiceId: validatedData.brandVoiceId,
        templateId: validatedData.templateId,
        contentType: validatedData.contentType,
        prompt: validatedData.prompt,
        generatedContent: '', // Will be updated after generation
        aiProvider: validatedData.config?.provider || AIProvider.OPENAI,
        model: validatedData.config?.model || 'gpt-4-turbo-preview',
        tokensUsed: 0,
        status: GenerationStatus.IN_PROGRESS,
      },
    });

    try {
      // Prepare brand voice data for AI service
      const brandVoiceData = brandVoice ? {
        tone: brandVoice.tone,
        style: brandVoice.style,
        targetAudience: brandVoice.targetAudience || undefined,
        keywords: brandVoice.keywords,
        guidelines: brandVoice.guidelines || undefined,
      } : undefined;

      // Generate content using AI service
      const aiResponse = await aiService.generateContent({
        prompt: validatedData.prompt,
        contentType: validatedData.contentType,
        brandVoice: brandVoiceData,
        config: validatedData.config,
      });

      // Update content generation record with results
      const updatedGeneration = await db.contentGeneration.update({
        where: { id: contentGeneration.id },
        data: {
          generatedContent: aiResponse.content,
          tokensUsed: aiResponse.tokensUsed,
          aiProvider: aiResponse.provider,
          model: aiResponse.model,
          status: GenerationStatus.COMPLETED,
          metadata: aiResponse.metadata,
        },
        include: {
          brandVoice: {
            select: {
              id: true,
              name: true,
              tone: true,
              style: true,
            },
          },
          template: {
            select: {
              id: true,
              name: true,
              category: true,
            },
          },
        },
      });

      // Update user usage statistics
      const now = new Date();
      const month = now.getMonth() + 1;
      const year = now.getFullYear();

      await db.usageStats.upsert({
        where: {
          userId_month_year: {
            userId,
            month,
            year,
          },
        },
        update: {
          contentGenerations: { increment: 1 },
          tokensUsed: { increment: aiResponse.tokensUsed },
          apiCalls: { increment: 1 },
        },
        create: {
          userId,
          month,
          year,
          contentGenerations: 1,
          tokensUsed: aiResponse.tokensUsed,
          apiCalls: 1,
        },
      });

      // Log business event
      loggerHelpers.logBusiness('content_generated', userId, {
        contentType: validatedData.contentType,
        aiProvider: aiResponse.provider,
        model: aiResponse.model,
        tokensUsed: aiResponse.tokensUsed,
        brandVoiceUsed: !!brandVoice,
        templateUsed: !!template,
      });

      res.status(201).json({
        message: 'Content generated successfully',
        content: updatedGeneration,
      });
    } catch (error) {
      // Update status to failed
      await db.contentGeneration.update({
        where: { id: contentGeneration.id },
        data: { status: GenerationStatus.FAILED },
      });

      throw error;
    }
  })
);

// Public demo endpoint for content generation (no auth required)
router.post('/demo/generate', 
  asyncHandler(async (req, res) => {
    const validatedData = publicGenerateSchema.parse(req.body);

    try {
      // Create a simple prompt based on the input
      let enhancedPrompt = validatedData.prompt;
      
      // Add context based on content type and tone
      const contextMap: Record<string, string> = {
        'blog-post': 'Write a comprehensive blog post about',
        'social-media': 'Create an engaging social media post about',
        'email': 'Write a professional email about',
        'product-description': 'Write a compelling product description for',
        'ad-copy': 'Create persuasive advertising copy for'
      };
      
      const toneMap: Record<string, string> = {
        'professional': 'in a professional and authoritative tone',
        'casual': 'in a casual and friendly tone',
        'friendly': 'in a warm and approachable tone',
        'formal': 'in a formal and respectful tone',
        'creative': 'in a creative and engaging tone'
      };
      
      const lengthMap: Record<string, string> = {
        'short': 'Keep it concise (100-200 words).',
        'medium': 'Make it moderately detailed (300-500 words).',
        'long': 'Provide comprehensive coverage (600-800 words).'
      };
      
      const context = contextMap[validatedData.contentType] || 'Write about';
      const tone = toneMap[validatedData.tone] || 'in a professional tone';
      const length = lengthMap[validatedData.length] || 'Make it moderately detailed.';
      
      enhancedPrompt = `${context} ${validatedData.prompt} ${tone}. ${length}`;
      
      // Generate content using AI service
      const generatedContent = await aiService.generateContent({
        prompt: enhancedPrompt,
        provider: AIProvider.OPENAI,
        model: 'gpt-4-turbo-preview',
        maxTokens: validatedData.length === 'short' ? 300 : validatedData.length === 'long' ? 1000 : 600,
        temperature: 0.7,
      });
      
      res.status(200).json({
        message: 'Content generated successfully',
        content: generatedContent,
      });
    } catch (error) {
      console.error('Demo content generation error:', error);
      throw new AppError('Failed to generate content. Please try again.', 500);
    }
  })
);

// Get content generation history
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const validatedQuery = listContentSchema.parse(req.query);
  const userId = req.user!.id;

  const skip = (validatedQuery.page - 1) * validatedQuery.limit;

  // Build where clause
  const where: any = { userId };
  
  if (validatedQuery.contentType) {
    where.contentType = validatedQuery.contentType;
  }

  if (validatedQuery.search) {
    where.OR = [
      { prompt: { contains: validatedQuery.search, mode: 'insensitive' } },
      { generatedContent: { contains: validatedQuery.search, mode: 'insensitive' } },
    ];
  }

  // Get content generations with pagination
  const [contentGenerations, total] = await Promise.all([
    db.contentGeneration.findMany({
      where,
      include: {
        brandVoice: {
          select: {
            id: true,
            name: true,
            tone: true,
            style: true,
          },
        },
        template: {
          select: {
            id: true,
            name: true,
            category: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: validatedQuery.limit,
    }),
    db.contentGeneration.count({ where }),
  ]);

  const totalPages = Math.ceil(total / validatedQuery.limit);

  res.json({
    contentGenerations,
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

// Get specific content generation
router.get('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const contentGeneration = await db.contentGeneration.findFirst({
    where: {
      id,
      userId,
    },
    include: {
      brandVoice: {
        select: {
          id: true,
          name: true,
          tone: true,
          style: true,
          targetAudience: true,
          keywords: true,
          guidelines: true,
        },
      },
      template: {
        select: {
          id: true,
          name: true,
          description: true,
          category: true,
          prompt: true,
        },
      },
    },
  });

  if (!contentGeneration) {
    throw new AppError('Content generation not found', 404);
  }

  res.json({ content: contentGeneration });
}));

// Update content generation
router.put('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateContentSchema.parse(req.body);
  const userId = req.user!.id;

  // Check if content generation exists and belongs to user
  const existingContent = await db.contentGeneration.findFirst({
    where: {
      id,
      userId,
    },
  });

  if (!existingContent) {
    throw new AppError('Content generation not found', 404);
  }

  // Update content
  const updatedContent = await db.contentGeneration.update({
    where: { id },
    data: {
      generatedContent: validatedData.generatedContent,
      updatedAt: new Date(),
    },
    include: {
      brandVoice: {
        select: {
          id: true,
          name: true,
          tone: true,
          style: true,
        },
      },
      template: {
        select: {
          id: true,
          name: true,
          category: true,
        },
      },
    },
  });

  // Log business event
  loggerHelpers.logBusiness('content_updated', userId, {
    contentId: id,
    contentType: updatedContent.contentType,
  });

  res.json({
    message: 'Content updated successfully',
    content: updatedContent,
  });
}));

// Delete content generation
router.delete('/:id', authenticate, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  // Check if content generation exists and belongs to user
  const existingContent = await db.contentGeneration.findFirst({
    where: {
      id,
      userId,
    },
  });

  if (!existingContent) {
    throw new AppError('Content generation not found', 404);
  }

  // Delete content
  await db.contentGeneration.delete({
    where: { id },
  });

  // Log business event
  loggerHelpers.logBusiness('content_deleted', userId, {
    contentId: id,
    contentType: existingContent.contentType,
  });

  res.json({ message: 'Content deleted successfully' });
}));

// Get content statistics
router.get('/stats/overview', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  // Get current month stats
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const [currentMonthStats, totalStats, recentGenerations] = await Promise.all([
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
    
    // All-time stats
    db.contentGeneration.groupBy({
      by: ['contentType'],
      where: { userId },
      _count: { id: true },
    }),
    
    // Recent generations
    db.contentGeneration.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        contentType: true,
        createdAt: true,
        status: true,
      },
    }),
  ]);

  // Calculate subscription limits based on user's tier
  const subscriptionLimits = {
    FREE: { contentGenerations: 5, tokensUsed: 10000 },
    STARTER: { contentGenerations: 50, tokensUsed: 100000 },
    PROFESSIONAL: { contentGenerations: 200, tokensUsed: 500000 },
    ENTERPRISE: { contentGenerations: 1000, tokensUsed: 2000000 },
  };

  const userLimits = subscriptionLimits[req.user!.subscriptionTier];
  const currentUsage = currentMonthStats || {
    contentGenerations: 0,
    tokensUsed: 0,
    apiCalls: 0,
  };

  res.json({
    currentMonth: {
      contentGenerations: currentUsage.contentGenerations,
      tokensUsed: currentUsage.tokensUsed,
      apiCalls: currentUsage.apiCalls,
    },
    limits: userLimits,
    usage: {
      contentGenerationsPercent: Math.round(
        (currentUsage.contentGenerations / userLimits.contentGenerations) * 100
      ),
      tokensUsedPercent: Math.round(
        (currentUsage.tokensUsed / userLimits.tokensUsed) * 100
      ),
    },
    contentTypeBreakdown: totalStats,
    recentGenerations,
  });
}));

export { router as contentRoutes };
export default router;