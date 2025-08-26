import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { stripeService } from '../services/stripe';
import { authenticateToken } from '../middleware/auth';
import { logger } from '../utils/logger';
import { config } from '../config/environment';

const router = Router();

// Validation schemas
const createCheckoutSessionSchema = z.object({
  priceId: z.string().min(1, 'Price ID is required'),
  successUrl: z.string().url('Valid success URL is required'),
  cancelUrl: z.string().url('Valid cancel URL is required'),
  trialPeriodDays: z.number().min(0).max(30).optional()
});

const billingPortalSchema = z.object({
  returnUrl: z.string().url('Valid return URL is required')
});

/**
 * GET /api/v1/payments/plans
 * Get all available subscription plans
 */
router.get('/plans', (req: Request, res: Response) => {
  try {
    const plans = stripeService.getPlans();
    
    res.json({
      success: true,
      data: plans
    });
  } catch (error) {
    logger.error('Failed to get plans', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve plans'
    });
  }
});

/**
 * POST /api/v1/payments/create-checkout-session
 * Create a Stripe checkout session for subscription
 */
router.post('/create-checkout-session', authenticateToken, async (req: Request, res: Response) => {
  try {
    const validatedData = createCheckoutSessionSchema.parse(req.body);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    const session = await stripeService.createCheckoutSession({
      userId,
      ...validatedData
    });

    res.json({
      success: true,
      data: {
        sessionId: session.id,
        url: session.url
      }
    });

    logger.info('Checkout session created', {
      userId,
      sessionId: session.id,
      priceId: validatedData.priceId
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request data',
        details: error.errors
      });
    }

    logger.error('Failed to create checkout session', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to create checkout session'
    });
  }
});

/**
 * POST /api/v1/payments/create-billing-portal-session
 * Create a Stripe billing portal session for subscription management
 */
router.post('/create-billing-portal-session', authenticateToken, async (req: Request, res: Response) => {
  try {
    const validatedData = billingPortalSchema.parse(req.body);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    const session = await stripeService.createBillingPortalSession(userId, validatedData.returnUrl);

    res.json({
      success: true,
      data: {
        url: session.url
      }
    });

    logger.info('Billing portal session created', {
      userId,
      sessionId: session.id
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request data',
        details: error.errors
      });
    }

    logger.error('Failed to create billing portal session', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to create billing portal session'
    });
  }
});

/**
 * GET /api/v1/payments/subscription
 * Get user's current subscription
 */
router.get('/subscription', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    const subscription = await stripeService.getUserSubscription(userId);

    res.json({
      success: true,
      data: subscription
    });
  } catch (error) {
    logger.error('Failed to get subscription', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve subscription'
    });
  }
});

/**
 * POST /api/v1/payments/cancel-subscription
 * Cancel user's subscription
 */
router.post('/cancel-subscription', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    await stripeService.cancelSubscription(userId);

    res.json({
      success: true,
      message: 'Subscription canceled successfully'
    });

    logger.info('Subscription canceled via API', { userId });
  } catch (error) {
    logger.error('Failed to cancel subscription', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to cancel subscription'
    });
  }
});

/**
 * POST /api/v1/payments/reactivate-subscription
 * Reactivate user's canceled subscription
 */
router.post('/reactivate-subscription', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    await stripeService.reactivateSubscription(userId);

    res.json({
      success: true,
      message: 'Subscription reactivated successfully'
    });

    logger.info('Subscription reactivated via API', { userId });
  } catch (error) {
    logger.error('Failed to reactivate subscription', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to reactivate subscription'
    });
  }
});

/**
 * POST /api/v1/payments/webhook
 * Handle Stripe webhooks
 */
router.post('/webhook', async (req: Request, res: Response) => {
  try {
    const signature = req.headers['stripe-signature'] as string;
    
    if (!signature) {
      return res.status(400).json({
        success: false,
        error: 'Missing Stripe signature'
      });
    }

    // Get raw body for webhook verification
    const payload = req.body;
    
    await stripeService.handleWebhook(payload, signature);

    res.json({ received: true });
  } catch (error) {
    logger.error('Webhook processing failed', { error });
    res.status(400).json({
      success: false,
      error: 'Webhook processing failed'
    });
  }
});

/**
 * GET /api/v1/payments/usage
 * Get user's current usage statistics
 */
router.get('/usage', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    // Mock usage data - in real implementation, fetch from database
    const usage = {
      contentGenerated: 87,
      contentLimit: 200,
      teamMembers: 2,
      teamMemberLimit: 3,
      currentPeriodStart: new Date('2024-01-15'),
      currentPeriodEnd: new Date('2024-02-15')
    };

    res.json({
      success: true,
      data: usage
    });
  } catch (error) {
    logger.error('Failed to get usage', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve usage statistics'
    });
  }
});

/**
 * GET /api/v1/payments/invoices
 * Get user's billing history
 */
router.get('/invoices', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    // Mock invoice data - in real implementation, fetch from Stripe
    const invoices = [
      {
        id: 'in_1234567890',
        date: '2024-01-15',
        amount: 39.00,
        currency: 'usd',
        status: 'paid',
        description: 'Professional Plan - Monthly',
        downloadUrl: '#'
      },
      {
        id: 'in_0987654321',
        date: '2023-12-15',
        amount: 39.00,
        currency: 'usd',
        status: 'paid',
        description: 'Professional Plan - Monthly',
        downloadUrl: '#'
      }
    ];

    res.json({
      success: true,
      data: invoices
    });
  } catch (error) {
    logger.error('Failed to get invoices', { error, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve billing history'
    });
  }
});

export { router as paymentRoutes };