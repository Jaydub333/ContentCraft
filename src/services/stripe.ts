import Stripe from 'stripe';
import { config } from '../config/environment';
import { logger } from '../utils/logger';
import { DatabaseService } from './database';

// Initialize Stripe with secret key
const stripe = new Stripe(config.stripe.secretKey || 'sk_test_dummy_key', {
  apiVersion: '2023-10-16',
});

export interface SubscriptionPlan {
  id: string;
  name: string;
  stripePriceId: string;
  price: number;
  interval: 'month' | 'year';
  features: string[];
  contentLimit: number;
  teamMemberLimit: number;
}

export interface CreateCheckoutSessionParams {
  userId: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  trialPeriodDays?: number;
}

export interface WebhookEvent {
  id: string;
  type: string;
  data: {
    object: any;
  };
}

export class StripeService {
  private db: DatabaseService;

  constructor() {
    this.db = new DatabaseService();
  }

  // Subscription plans configuration
  private readonly plans: SubscriptionPlan[] = [
    {
      id: 'starter',
      name: 'Starter',
      stripePriceId: 'price_starter_monthly',
      price: 19,
      interval: 'month',
      contentLimit: 5000, // 5,000 words/month
      teamMemberLimit: 1,
      features: [
        '5,000 words/month',
        '10 image generations/month',
        'Basic templates (50+)',
        'Email support',
        'Perfect for solopreneurs'
      ]
    },
    {
      id: 'professional',
      name: 'Professional',
      stripePriceId: 'price_professional_monthly',
      price: 39,
      interval: 'month',
      contentLimit: 25000, // 25,000 words/month
      teamMemberLimit: 3,
      features: [
        '25,000 words/month',
        '50 image generations/month',
        'All templates (200+)',
        'Brand voice training (3 profiles)',
        'Social media scheduling',
        'Priority support',
        'Most Popular Plan'
      ]
    },
    {
      id: 'agency',
      name: 'Agency',
      stripePriceId: 'price_agency_monthly',
      price: 79,
      interval: 'month',
      contentLimit: 100000, // 100,000 words/month
      teamMemberLimit: 5,
      features: [
        '100,000 words/month',
        '200 image generations/month',
        'Unlimited brand voices',
        'Team collaboration (5 users)',
        'White-label options',
        'Phone support',
        'Perfect for agencies'
      ]
    }
  ];

  /**
   * Get all available subscription plans
   */
  getPlans(): SubscriptionPlan[] {
    return this.plans;
  }

  /**
   * Get a specific plan by ID
   */
  getPlanById(planId: string): SubscriptionPlan | null {
    return this.plans.find(plan => plan.id === planId) || null;
  }

  /**
   * Create a Stripe checkout session for subscription
   */
  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<Stripe.Checkout.Session> {
    try {
      const { userId, priceId, successUrl, cancelUrl, trialPeriodDays = 14 } = params;

      // Get user information
      const user = await this.db.getUserById(userId);
      if (!user) {
        throw new Error('User not found');
      }

      // Create or retrieve Stripe customer
      let customerId = user.stripeCustomerId;
      if (!customerId) {
        const customer = await stripe.customers.create({
          email: user.email,
          name: user.name,
          metadata: {
            userId: userId
          }
        });
        customerId = customer.id;
        
        // Update user with Stripe customer ID
        await this.db.updateUser(userId, { stripeCustomerId: customerId });
      }

      // Create checkout session
      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        payment_method_types: ['card'],
        line_items: [
          {
            price: priceId,
            quantity: 1,
          },
        ],
        mode: 'subscription',
        success_url: successUrl,
        cancel_url: cancelUrl,
        subscription_data: {
          trial_period_days: trialPeriodDays,
          metadata: {
            userId: userId
          }
        },
        metadata: {
          userId: userId
        }
      });

      logger.info('Stripe checkout session created', {
        sessionId: session.id,
        userId,
        priceId
      });

      return session;
    } catch (error) {
      logger.error('Failed to create checkout session', { error, params });
      throw error;
    }
  }

  /**
   * Create a billing portal session for subscription management
   */
  async createBillingPortalSession(userId: string, returnUrl: string): Promise<Stripe.BillingPortal.Session> {
    try {
      const user = await this.db.getUserById(userId);
      if (!user || !user.stripeCustomerId) {
        throw new Error('User or Stripe customer not found');
      }

      const session = await stripe.billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: returnUrl,
      });

      logger.info('Billing portal session created', {
        sessionId: session.id,
        userId
      });

      return session;
    } catch (error) {
      logger.error('Failed to create billing portal session', { error, userId });
      throw error;
    }
  }

  /**
   * Get user's current subscription
   */
  async getUserSubscription(userId: string): Promise<any> {
    try {
      const user = await this.db.getUserById(userId);
      if (!user || !user.stripeCustomerId) {
        return null;
      }

      const subscriptions = await stripe.subscriptions.list({
        customer: user.stripeCustomerId,
        status: 'all',
        limit: 1
      });

      if (subscriptions.data.length === 0) {
        return null;
      }

      const subscription = subscriptions.data[0];
      const plan = this.plans.find(p => p.stripePriceId === subscription.items.data[0].price.id);

      return {
        id: subscription.id,
        status: subscription.status,
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
        trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
        plan: plan,
        priceId: subscription.items.data[0].price.id
      };
    } catch (error) {
      logger.error('Failed to get user subscription', { error, userId });
      throw error;
    }
  }

  /**
   * Cancel user's subscription
   */
  async cancelSubscription(userId: string): Promise<void> {
    try {
      const subscription = await this.getUserSubscription(userId);
      if (!subscription) {
        throw new Error('No active subscription found');
      }

      await stripe.subscriptions.update(subscription.id, {
        cancel_at_period_end: true
      });

      logger.info('Subscription canceled', {
        subscriptionId: subscription.id,
        userId
      });
    } catch (error) {
      logger.error('Failed to cancel subscription', { error, userId });
      throw error;
    }
  }

  /**
   * Reactivate a canceled subscription
   */
  async reactivateSubscription(userId: string): Promise<void> {
    try {
      const subscription = await this.getUserSubscription(userId);
      if (!subscription) {
        throw new Error('No subscription found');
      }

      await stripe.subscriptions.update(subscription.id, {
        cancel_at_period_end: false
      });

      logger.info('Subscription reactivated', {
        subscriptionId: subscription.id,
        userId
      });
    } catch (error) {
      logger.error('Failed to reactivate subscription', { error, userId });
      throw error;
    }
  }

  /**
   * Handle Stripe webhooks
   */
  async handleWebhook(payload: string, signature: string): Promise<void> {
    try {
      const event = stripe.webhooks.constructEvent(
        payload,
        signature,
        config.stripe.webhookSecret || 'whsec_dummy_secret'
      );

      logger.info('Stripe webhook received', {
        type: event.type,
        id: event.id
      });

      switch (event.type) {
        case 'customer.subscription.created':
          await this.handleSubscriptionCreated(event.data.object as Stripe.Subscription);
          break;
        case 'customer.subscription.updated':
          await this.handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
          break;
        case 'customer.subscription.deleted':
          await this.handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
          break;
        case 'invoice.payment_succeeded':
          await this.handlePaymentSucceeded(event.data.object as Stripe.Invoice);
          break;
        case 'invoice.payment_failed':
          await this.handlePaymentFailed(event.data.object as Stripe.Invoice);
          break;
        default:
          logger.info('Unhandled webhook event type', { type: event.type });
      }
    } catch (error) {
      logger.error('Webhook handling failed', { error });
      throw error;
    }
  }

  private async handleSubscriptionCreated(subscription: Stripe.Subscription): Promise<void> {
    const userId = subscription.metadata.userId;
    if (!userId) return;

    await this.db.updateUserSubscription(userId, {
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
      currentPeriodStart: new Date(subscription.current_period_start * 1000),
      currentPeriodEnd: new Date(subscription.current_period_end * 1000)
    });

    logger.info('Subscription created in database', {
      userId,
      subscriptionId: subscription.id
    });
  }

  private async handleSubscriptionUpdated(subscription: Stripe.Subscription): Promise<void> {
    const userId = subscription.metadata.userId;
    if (!userId) return;

    await this.db.updateUserSubscription(userId, {
      status: subscription.status,
      currentPeriodStart: new Date(subscription.current_period_start * 1000),
      currentPeriodEnd: new Date(subscription.current_period_end * 1000)
    });

    logger.info('Subscription updated in database', {
      userId,
      subscriptionId: subscription.id
    });
  }

  private async handleSubscriptionDeleted(subscription: Stripe.Subscription): Promise<void> {
    const userId = subscription.metadata.userId;
    if (!userId) return;

    await this.db.updateUserSubscription(userId, {
      status: 'canceled',
      canceledAt: new Date()
    });

    logger.info('Subscription deleted in database', {
      userId,
      subscriptionId: subscription.id
    });
  }

  private async handlePaymentSucceeded(invoice: Stripe.Invoice): Promise<void> {
    logger.info('Payment succeeded', {
      invoiceId: invoice.id,
      customerId: invoice.customer
    });
    // Additional logic for successful payments
  }

  private async handlePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
    logger.error('Payment failed', {
      invoiceId: invoice.id,
      customerId: invoice.customer
    });
    // Additional logic for failed payments (e.g., send notification)
  }
}

export const stripeService = new StripeService();