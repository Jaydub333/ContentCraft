import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { logger } from '../utils/logger';

const prisma = new PrismaClient();

async function main() {
  logger.info('Starting database seeding...');

  try {
    // Clean existing data (in development only)
    if (process.env.NODE_ENV === 'development') {
      logger.info('Cleaning existing data...');
      await prisma.contentGeneration.deleteMany();
      await prisma.brandVoice.deleteMany();
      await prisma.template.deleteMany();
      await prisma.subscription.deleteMany();
      await prisma.user.deleteMany();
    }

    // Create admin user
    const adminPassword = await bcrypt.hash('admin123', 12);
    const adminUser = await prisma.user.create({
      data: {
        email: 'admin@contentcraft.ai',
        password: adminPassword,
        firstName: 'Admin',
        lastName: 'User',
        role: 'ADMIN',
        isEmailVerified: true,
        subscriptionTier: 'ENTERPRISE',
        monthlyGenerations: 0,
        totalGenerations: 0,
      },
    });
    logger.info(`Created admin user: ${adminUser.email}`);

    // Create test users
    const testUsers = [
      {
        email: 'john@example.com',
        password: await bcrypt.hash('password123', 12),
        firstName: 'John',
        lastName: 'Doe',
        role: 'USER' as const,
        subscriptionTier: 'PROFESSIONAL' as const,
      },
      {
        email: 'jane@example.com',
        password: await bcrypt.hash('password123', 12),
        firstName: 'Jane',
        lastName: 'Smith',
        role: 'USER' as const,
        subscriptionTier: 'STARTER' as const,
      },
      {
        email: 'bob@example.com',
        password: await bcrypt.hash('password123', 12),
        firstName: 'Bob',
        lastName: 'Johnson',
        role: 'USER' as const,
        subscriptionTier: 'FREE' as const,
      },
    ];

    const createdUsers = [];
    for (const userData of testUsers) {
      const user = await prisma.user.create({
        data: {
          ...userData,
          isEmailVerified: true,
          monthlyGenerations: 0,
          totalGenerations: Math.floor(Math.random() * 50),
        },
      });
      createdUsers.push(user);
      logger.info(`Created test user: ${user.email}`);
    }

    // Create subscriptions for test users
    for (const user of createdUsers) {
      if (user.subscriptionTier !== 'FREE') {
        await prisma.subscription.create({
          data: {
            userId: user.id,
            stripeCustomerId: `cus_test_${user.id}`,
            stripeSubscriptionId: `sub_test_${user.id}`,
            status: 'ACTIVE',
            tier: user.subscriptionTier,
            currentPeriodStart: new Date(),
            currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
          },
        });
      }
    }
    logger.info('Created test subscriptions');

    // Create sample templates
    const templates = [
      {
        name: 'Blog Post Introduction',
        description: 'Create engaging introductions for blog posts',
        contentType: 'BLOG_POST' as const,
        category: 'Content Marketing',
        prompt: 'Write an engaging introduction for a blog post about {{topic}}. The target audience is {{audience}}. Make it compelling and include a hook that draws readers in.',
        variables: ['topic', 'audience'],
        tags: ['blog', 'introduction', 'content-marketing'],
        isPublic: true,
        createdById: adminUser.id,
      },
      {
        name: 'Social Media Caption',
        description: 'Generate catchy social media captions',
        contentType: 'SOCIAL_MEDIA' as const,
        category: 'Social Media',
        prompt: 'Create a catchy social media caption for {{platform}} about {{topic}}. Include relevant hashtags and make it engaging for {{audience}}. Keep it within {{character_limit}} characters.',
        variables: ['platform', 'topic', 'audience', 'character_limit'],
        tags: ['social-media', 'caption', 'engagement'],
        isPublic: true,
        createdById: adminUser.id,
      },
      {
        name: 'Product Description',
        description: 'Write compelling product descriptions',
        contentType: 'PRODUCT_DESCRIPTION' as const,
        category: 'E-commerce',
        prompt: 'Write a compelling product description for {{product_name}}. Highlight the key features: {{features}}. Target audience: {{target_audience}}. Focus on benefits and include a call-to-action.',
        variables: ['product_name', 'features', 'target_audience'],
        tags: ['product', 'description', 'e-commerce', 'sales'],
        isPublic: true,
        createdById: adminUser.id,
      },
      {
        name: 'Email Subject Line',
        description: 'Create compelling email subject lines',
        contentType: 'EMAIL' as const,
        category: 'Email Marketing',
        prompt: 'Create 5 compelling email subject lines for {{email_type}} about {{topic}}. Make them attention-grabbing and relevant to {{audience}}. Avoid spam words.',
        variables: ['email_type', 'topic', 'audience'],
        tags: ['email', 'subject-line', 'marketing'],
        isPublic: true,
        createdById: adminUser.id,
      },
      {
        name: 'Press Release',
        description: 'Write professional press releases',
        contentType: 'PRESS_RELEASE' as const,
        category: 'Public Relations',
        prompt: 'Write a professional press release about {{announcement}}. Company: {{company_name}}. Include key details: {{details}}. Make it newsworthy and follow standard press release format.',
        variables: ['announcement', 'company_name', 'details'],
        tags: ['press-release', 'pr', 'announcement'],
        isPublic: true,
        createdById: adminUser.id,
      },
    ];

    for (const templateData of templates) {
      const template = await prisma.template.create({
        data: templateData,
      });
      logger.info(`Created template: ${template.name}`);
    }

    // Create sample brand voices
    const brandVoices = [
      {
        name: 'Professional & Authoritative',
        description: 'Formal, expert tone for B2B content',
        tone: 'Professional, authoritative, and informative',
        style: 'Formal language with industry expertise',
        vocabulary: 'Technical terms, business jargon, precise language',
        userId: createdUsers[0].id,
        isDefault: true,
      },
      {
        name: 'Friendly & Conversational',
        description: 'Casual, approachable tone for consumer brands',
        tone: 'Friendly, conversational, and approachable',
        style: 'Casual language with personal touches',
        vocabulary: 'Everyday language, contractions, relatable terms',
        userId: createdUsers[0].id,
        isDefault: false,
      },
      {
        name: 'Creative & Playful',
        description: 'Fun, creative tone for lifestyle brands',
        tone: 'Creative, playful, and energetic',
        style: 'Creative language with humor and personality',
        vocabulary: 'Trendy terms, creative expressions, emotive language',
        userId: createdUsers[1].id,
        isDefault: true,
      },
    ];

    for (const voiceData of brandVoices) {
      const voice = await prisma.brandVoice.create({
        data: voiceData,
      });
      logger.info(`Created brand voice: ${voice.name}`);
    }

    // Create sample content
    const sampleContent = [
      {
        contentType: 'BLOG_POST' as const,
        generatedContent: 'Social media engagement is crucial for building a strong online presence. Here are proven strategies to increase your engagement rates...',
        prompt: 'Write a blog post about boosting social media engagement',
        aiProvider: 'OPENAI' as const,
        model: 'gpt-4',
        tokensUsed: 150,
        status: 'COMPLETED' as const,
        userId: createdUsers[0].id,
        brandVoiceId: null,
        templateId: null,
      },
      {
        contentType: 'SOCIAL_MEDIA' as const,
        generatedContent: '🚀 Exciting news! We\'re thrilled to announce the launch of our revolutionary new product. Get ready to transform your workflow! #ProductLaunch #Innovation',
        prompt: 'Create a social media post announcing a new product launch',
        aiProvider: 'OPENAI' as const,
        model: 'gpt-4',
        tokensUsed: 75,
        status: 'COMPLETED' as const,
        userId: createdUsers[1].id,
        brandVoiceId: null,
        templateId: null,
      },
    ];

    for (const contentData of sampleContent) {
      const content = await prisma.contentGeneration.create({
        data: contentData,
      });
      logger.info(`Created sample content: ${content.id}`);
    }

    logger.info('Database seeding completed successfully!');
  } catch (error) {
    logger.error('Error seeding database:', error);
    throw error;
  }
}

main()
  .catch((e) => {
    logger.error('Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });