import express from 'express';
import { z } from 'zod';
import Stripe from 'stripe';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { authenticate } from '@/middleware/auth';
import { loggerHelpers } from '@/utils/logger';
import { SubscriptionTier, SubscriptionStatus } from '@prisma/client';

const router = express.Router();

// Initialize Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2023-10-16',
});

// Validation schemas
const createCheckoutSessionSchema = z.object({
  priceId: z.string().min(1, 'Price ID is required'),
  successUrl: z.string().url('Valid success URL is required'),
  cancelUrl: z.string().url('Valid cancel URL is required'),
});

const createPortalSessionSchema = z.object({
  returnUrl: z.string().url('Valid return URL is required'),
});

const webhookSchema = z.object({
  type: z.string(),
  data: z.object({
    object: z.any(),
  }),
});

// Subscription tier configurations
const SUBSCRIPTION_CONFIGS = {
  [SubscriptionTier.FREE]: {
    name: 'Free',
    monthlyWords: 1000,
    monthlyImages: 5,
    features: ['1,000 words/month', '5 image generations/month', 'Basic templates', 'Email support'],
  },
  [SubscriptionTier.STARTER]: {
    name: 'Starter',
    monthlyWords: 5000,
    monthlyImages: 10,
    features: ['5,000 words/month', '10 image generations/month', 'Basic templates (50+)', 'Email support'],
  },
  [SubscriptionTier.PROFESSIONAL]: {
    name: 'Professional',
    monthlyWords: 25000,
    monthlyImages: 50,
    features: ['25,000 words/month', '50 image generations/month', 'All templates (200+)', 'Brand voice training (3 profiles)', 'Social media scheduling', 'Priority support'],
  },
  [SubscriptionTier.ENTERPRISE]: {
    name: 'Agency',
    monthlyWords: 100000,
    monthlyImages: 200,
    features: ['100,000 words/month', '200 image generations/month', 'Unlimited brand voices', 'Team collaboration (5 users)', 'White-label options', 'Phone support'],
  },
};

// Get current subscription
router.get('/subscription', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      subscriptionTier: true,
      stripeCustomerId: true,
      stripeSubscriptionId: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  // Get current month usage
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const currentUsage = await db.usageStats.findUnique({
    where: {
      userId_month_year: {
        userId,
        month: currentMonth,
        year: currentYear,
      },
    },
  });

  // Get subscription details from Stripe if exists
  let stripeSubscription = null;
  if (user.stripeSubscriptionId) {
    try {
      stripeSubscription = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
    } catch (error) {
      loggerHelpers.logError('Failed to retrieve Stripe subscription', error as Error, {
        userId,
        subscriptionId: user.stripeSubscriptionId,
      });
    }
  }

  const config = SUBSCRIPTION_CONFIGS[user.subscriptionTier];
  const usage = currentUsage?.contentGenerations || 0;
  const wordLimit = config.monthlyWords;
  const imageLimit = config.monthlyImages;

  res.json({
    subscription: {
      tier: user.subscriptionTier,
      name: config.name,
      features: config.features,
      monthlyWordLimit: wordLimit,
      monthlyImageLimit: imageLimit,
      currentUsage: usage,
      remainingWords: wordLimit === -1 ? -1 : Math.max(0, wordLimit - usage),
      remainingImages: imageLimit === -1 ? -1 : Math.max(0, imageLimit - usage),
      stripeSubscription: stripeSubscription ? {
        id: stripeSubscription.id,
        status: stripeSubscription.status,
        currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
        currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000),
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
      } : null,
    },
  });
}));

// Get available plans
router.get('/plans', asyncHandler(async (req, res) => {
  // Get prices from Stripe
  const prices = await stripe.prices.list({
    active: true,
    expand: ['data.product'],
  });

  // Map prices to subscription tiers
  const plans = Object.entries(SUBSCRIPTION_CONFIGS).map(([tier, config]) => {
    const stripePrice = prices.data.find(price => 
      (price.product as Stripe.Product).metadata?.tier === tier
    );

    return {
      tier,
      name: config.name,
      features: config.features,
      monthlyWordLimit: config.monthlyWords,
      monthlyImageLimit: config.monthlyImages,
      price: stripePrice ? {
        id: stripePrice.id,
        amount: stripePrice.unit_amount,
        currency: stripePrice.currency,
        interval: stripePrice.recurring?.interval,
      } : null,
    };
  });

  res.json({ plans });
}));

// Create checkout session
router.post('/checkout', authenticate, asyncHandler(async (req, res) => {
  const validatedData = createCheckoutSessionSchema.parse(req.body);
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      stripeCustomerId: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  // Create or get Stripe customer
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email,
      metadata: {
        userId,
      },
    });
    customerId = customer.id;

    // Update user with Stripe customer ID
    await db.user.update({
      where: { id: userId },
      data: { stripeCustomerId: customerId },
    });
  }

  // Create checkout session
  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    payment_method_types: ['card'],
    line_items: [
      {
        price: validatedData.priceId,
        quantity: 1,
      },
    ],
    mode: 'subscription',
    success_url: validatedData.successUrl,
    cancel_url: validatedData.cancelUrl,
    metadata: {
      userId,
    },
  });

  // Log checkout session creation
  loggerHelpers.logBusiness('checkout_session_created', userId, {
    sessionId: session.id,
    priceId: validatedData.priceId,
  });

  res.json({
    sessionId: session.id,
    url: session.url,
  });
}));

// Create customer portal session
router.post('/portal', authenticate, asyncHandler(async (req, res) => {
  const validatedData = createPortalSessionSchema.parse(req.body);
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      stripeCustomerId: true,
    },
  });

  if (!user?.stripeCustomerId) {
    throw new AppError('No billing account found', 404);
  }

  // Create portal session
  const session = await stripe.billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: validatedData.returnUrl,
  });

  // Log portal session creation
  loggerHelpers.logBusiness('portal_session_created', userId, {
    sessionId: session.id,
  });

  res.json({
    url: session.url,
  });
}));

// Get billing history
router.get('/history', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      stripeCustomerId: true,
    },
  });

  if (!user?.stripeCustomerId) {
    return res.json({ invoices: [] });
  }

  // Get invoices from Stripe
  const invoices = await stripe.invoices.list({
    customer: user.stripeCustomerId,
    limit: 20,
  });

  const formattedInvoices = invoices.data.map(invoice => ({
    id: invoice.id,
    amount: invoice.amount_paid,
    currency: invoice.currency,
    status: invoice.status,
    date: new Date(invoice.created * 1000),
    invoiceUrl: invoice.hosted_invoice_url,
    pdfUrl: invoice.invoice_pdf,
  }));

  res.json({ invoices: formattedInvoices });
}));

// Cancel subscription
router.post('/cancel', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      stripeSubscriptionId: true,
    },
  });

  if (!user?.stripeSubscriptionId) {
    throw new AppError('No active subscription found', 404);
  }

  // Cancel subscription at period end
  const subscription = await stripe.subscriptions.update(user.stripeSubscriptionId, {
    cancel_at_period_end: true,
  });

  // Log subscription cancellation
  loggerHelpers.logBusiness('subscription_cancelled', userId, {
    subscriptionId: subscription.id,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    currentPeriodEnd: new Date(subscription.current_period_end * 1000),
  });

  res.json({
    message: 'Subscription will be cancelled at the end of the current billing period',
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    currentPeriodEnd: new Date(subscription.current_period_end * 1000),
  });
}));

// Reactivate subscription
router.post('/reactivate', authenticate, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      stripeSubscriptionId: true,
    },
  });

  if (!user?.stripeSubscriptionId) {
    throw new AppError('No subscription found', 404);
  }

  // Reactivate subscription
  const subscription = await stripe.subscriptions.update(user.stripeSubscriptionId, {
    cancel_at_period_end: false,
  });

  // Log subscription reactivation
  loggerHelpers.logBusiness('subscription_reactivated', userId, {
    subscriptionId: subscription.id,
  });

  res.json({
    message: 'Subscription reactivated successfully',
    subscription: {
      id: subscription.id,
      status: subscription.status,
      currentPeriodEnd: new Date(subscription.current_period_end * 1000),
    },
  });
}));

// Stripe webhook handler
router.post('/webhook', express.raw({ type: 'application/json' }), asyncHandler(async (req, res) => {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (error) {
    loggerHelpers.logError('Webhook signature verification failed', error as Error, {
      signature: sig,
    });
    throw new AppError('Webhook signature verification failed', 400);
  }

  // Handle the event
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const subscription = event.data.object as Stripe.Subscription;
      await handleSubscriptionUpdate(subscription);
      break;
    }

    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;
      await handleSubscriptionCancellation(subscription);
      break;
    }

    case 'invoice.payment_succeeded': {
      const invoice = event.data.object as Stripe.Invoice;
      await handlePaymentSucceeded(invoice);
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice;
      await handlePaymentFailed(invoice);
      break;
    }

    default:
      loggerHelpers.logBusiness('unhandled_webhook_event', 'system', {
        eventType: event.type,
        eventId: event.id,
      });
  }

  res.json({ received: true });
}));

// Helper functions for webhook handling
async function handleSubscriptionUpdate(subscription: Stripe.Subscription) {
  const customerId = subscription.customer as string;
  
  // Find user by Stripe customer ID
  const user = await db.user.findFirst({
    where: { stripeCustomerId: customerId },
  });

  if (!user) {
    loggerHelpers.logError('User not found for subscription update', new Error('User not found'), {
      customerId,
      subscriptionId: subscription.id,
    });
    return;
  }

  // Determine subscription tier from price
  const priceId = subscription.items.data[0]?.price.id;
  const price = await stripe.prices.retrieve(priceId);
  const product = await stripe.products.retrieve(price.product as string);
  const tier = product.metadata?.tier as SubscriptionTier;

  if (!tier || !Object.values(SubscriptionTier).includes(tier)) {
    loggerHelpers.logError('Invalid subscription tier', new Error('Invalid tier'), {
      tier,
      productId: product.id,
      subscriptionId: subscription.id,
    });
    return;
  }

  // Update user subscription
  await db.user.update({
    where: { id: user.id },
    data: {
      subscriptionTier: tier,
      stripeSubscriptionId: subscription.id,
    },
  });

  // Clear user cache
  await cache.del(`user:${user.id}`);

  loggerHelpers.logBusiness('subscription_updated', user.id, {
    subscriptionId: subscription.id,
    tier,
    status: subscription.status,
  });
}

async function handleSubscriptionCancellation(subscription: Stripe.Subscription) {
  const customerId = subscription.customer as string;
  
  // Find user by Stripe customer ID
  const user = await db.user.findFirst({
    where: { stripeCustomerId: customerId },
  });

  if (!user) {
    loggerHelpers.logError('User not found for subscription cancellation', new Error('User not found'), {
      customerId,
      subscriptionId: subscription.id,
    });
    return;
  }

  // Downgrade to free tier
  await db.user.update({
    where: { id: user.id },
    data: {
      subscriptionTier: SubscriptionTier.FREE,
      stripeSubscriptionId: null,
    },
  });

  // Clear user cache
  await cache.del(`user:${user.id}`);

  loggerHelpers.logBusiness('subscription_cancelled_webhook', user.id, {
    subscriptionId: subscription.id,
    previousTier: user.subscriptionTier,
  });
}

async function handlePaymentSucceeded(invoice: Stripe.Invoice) {
  const customerId = invoice.customer as string;
  
  // Find user by Stripe customer ID
  const user = await db.user.findFirst({
    where: { stripeCustomerId: customerId },
  });

  if (!user) {
    return;
  }

  loggerHelpers.logBusiness('payment_succeeded', user.id, {
    invoiceId: invoice.id,
    amount: invoice.amount_paid,
    currency: invoice.currency,
  });
}

async function handlePaymentFailed(invoice: Stripe.Invoice) {
  const customerId = invoice.customer as string;
  
  // Find user by Stripe customer ID
  const user = await db.user.findFirst({
    where: { stripeCustomerId: customerId },
  });

  if (!user) {
    return;
  }

  loggerHelpers.logBusiness('payment_failed', user.id, {
    invoiceId: invoice.id,
    amount: invoice.amount_due,
    currency: invoice.currency,
    attemptCount: invoice.attempt_count,
  });

  // TODO: Send email notification about failed payment
  // TODO: Implement grace period logic
}

export { router as billingRoutes };
export default router;