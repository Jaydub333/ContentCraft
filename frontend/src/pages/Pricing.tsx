import React, { useState } from 'react';
import { Check, Star, Zap, Crown } from 'lucide-react';

interface PricingTier {
  id: string;
  name: string;
  price: number;
  period: string;
  description: string;
  features: string[];
  popular?: boolean;
  icon: React.ReactNode;
  buttonText: string;
  stripePriceId?: string;
}

const Pricing: React.FC = () => {
  const [isAnnual, setIsAnnual] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);

  const plans = [
    {
      id: 'starter',
      name: 'Starter',
      price: isAnnual ? 15 : 19,
      period: isAnnual ? '/month (billed annually)' : '/month',
      description: 'Perfect for solopreneurs and new businesses getting started',
      icon: <Zap className="h-6 w-6" />,
      features: [
        '5,000 words/month',
        '10 image generations/month',
        'Basic templates (50+)',
        'Email support',
        'Perfect for solopreneurs'
      ],
      buttonText: 'Start Free Trial',
      stripePriceId: isAnnual ? 'price_starter_annual' : 'price_starter_monthly'
    },
    {
      id: 'professional',
      name: 'Professional',
      price: isAnnual ? 31 : 39,
      period: isAnnual ? '/month (billed annually)' : '/month',
      description: 'Ideal for small businesses and marketing teams',
      icon: <Target className="h-6 w-6" />,
      features: [
        '25,000 words/month',
        '50 image generations/month',
        'All templates (200+)',
        'Brand voice training (3 profiles)',
        'Social media scheduling',
        'Priority support',
        'Most Popular Plan'
      ],
      buttonText: 'Start Free Trial',
      popular: true,
      stripePriceId: isAnnual ? 'price_professional_annual' : 'price_professional_monthly'
    },
    {
      id: 'agency',
      name: 'Agency',
      price: isAnnual ? 63 : 79,
      period: isAnnual ? '/month (billed annually)' : '/month',
      description: 'For marketing agencies and larger SMBs',
      icon: <Crown className="h-6 w-6" />,
      features: [
        '100,000 words/month',
        '200 image generations/month',
        'Unlimited brand voices',
        'Team collaboration (5 users)',
        'White-label options',
        'Phone support',
        'Perfect for agencies'
      ],
      buttonText: 'Contact Sales',
      stripePriceId: isAnnual ? 'price_agency_annual' : 'price_agency_monthly'
    }
  ];

  const handleSubscribe = async (tier: PricingTier) => {
    setLoading(tier.id);
    
    try {
      // Mock subscription process for now
      console.log(`Subscribing to ${tier.name} plan`);
      
      // In a real implementation, this would:
      // 1. Create a Stripe checkout session
      // 2. Redirect to Stripe checkout
      // 3. Handle success/cancel callbacks
      
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      alert(`Successfully subscribed to ${tier.name} plan! (Demo mode)`);
    } catch (error) {
      console.error('Subscription error:', error);
      alert('Subscription failed. Please try again.');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            Choose Your Perfect Plan
          </h1>
          <p className="text-xl text-gray-600 mb-8">
            Start creating professional content with AI-powered assistance
          </p>
          
          {/* Billing Toggle */}
          <div className="flex items-center justify-center mb-8">
            <span className={`mr-3 ${!isAnnual ? 'text-gray-900 font-medium' : 'text-gray-500'}`}>
              Monthly
            </span>
            <button
              onClick={() => setIsAnnual(!isAnnual)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 ${
                isAnnual ? 'bg-primary-600' : 'bg-gray-200'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  isAnnual ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <span className={`ml-3 ${isAnnual ? 'text-gray-900 font-medium' : 'text-gray-500'}`}>
              Annual
              <span className="ml-1 text-sm text-green-600 font-medium">(Save 20%)</span>
            </span>
          </div>
        </div>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {pricingTiers.map((tier) => (
            <div
              key={tier.id}
              className={`relative rounded-2xl border-2 p-8 shadow-lg transition-all hover:shadow-xl ${
                tier.popular
                  ? 'border-primary-500 bg-white ring-2 ring-primary-500'
                  : 'border-gray-200 bg-white hover:border-gray-300'
              }`}
            >
              {tier.popular && (
                <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                  <span className="bg-primary-500 text-white px-4 py-1 rounded-full text-sm font-medium">
                    Most Popular
                  </span>
                </div>
              )}
              
              <div className="text-center">
                <div className={`inline-flex items-center justify-center w-12 h-12 rounded-lg mb-4 ${
                  tier.popular ? 'bg-primary-100 text-primary-600' : 'bg-gray-100 text-gray-600'
                }`}>
                  {tier.icon}
                </div>
                
                <h3 className="text-2xl font-bold text-gray-900 mb-2">{tier.name}</h3>
                <p className="text-gray-600 mb-6">{tier.description}</p>
                
                <div className="mb-6">
                  <span className="text-4xl font-bold text-gray-900">${tier.price}</span>
                  <span className="text-gray-600">{tier.period}</span>
                </div>
                
                <button
                  onClick={() => handleSubscribe(tier)}
                  disabled={loading === tier.id}
                  className={`w-full py-3 px-6 rounded-lg font-medium transition-colors ${
                    tier.popular
                      ? 'bg-primary-600 text-white hover:bg-primary-700 disabled:bg-primary-400'
                      : 'bg-gray-900 text-white hover:bg-gray-800 disabled:bg-gray-400'
                  }`}
                >
                  {loading === tier.id ? (
                    <div className="flex items-center justify-center">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Processing...
                    </div>
                  ) : (
                    tier.buttonText
                  )}
                </button>
              </div>
              
              <div className="mt-8">
                <h4 className="text-sm font-medium text-gray-900 mb-4">What's included:</h4>
                <ul className="space-y-3">
                  {tier.features.map((feature, index) => (
                    <li key={index} className="flex items-start">
                      <Check className="h-5 w-5 text-green-500 mr-3 mt-0.5 flex-shrink-0" />
                      <span className="text-gray-600">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
        
        {/* FAQ Section */}
        <div className="mt-16 text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-8">Frequently Asked Questions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
            <div>
              <h3 className="font-medium text-gray-900 mb-2">Can I change plans anytime?</h3>
              <p className="text-gray-600">Yes, you can upgrade or downgrade your plan at any time. Changes take effect immediately.</p>
            </div>
            <div>
              <h3 className="font-medium text-gray-900 mb-2">Is there a free trial?</h3>
              <p className="text-gray-600">Yes, all paid plans come with a 14-day free trial. No credit card required to start.</p>
            </div>
            <div>
              <h3 className="font-medium text-gray-900 mb-2">What payment methods do you accept?</h3>
              <p className="text-gray-600">We accept all major credit cards, PayPal, and bank transfers for annual plans.</p>
            </div>
            <div>
              <h3 className="font-medium text-gray-900 mb-2">Can I cancel anytime?</h3>
              <p className="text-gray-600">Yes, you can cancel your subscription at any time. You'll continue to have access until the end of your billing period.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Pricing;