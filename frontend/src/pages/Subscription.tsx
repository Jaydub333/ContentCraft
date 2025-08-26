import React, { useState, useEffect } from 'react';
import { CreditCard, Calendar, Users, Zap, AlertCircle, CheckCircle } from 'lucide-react';

interface SubscriptionData {
  id: string;
  planName: string;
  status: 'active' | 'canceled' | 'past_due' | 'trialing';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  trialEnd?: string;
  price: number;
  currency: string;
  interval: 'month' | 'year';
  usage: {
    contentGenerated: number;
    contentLimit: number;
    teamMembers: number;
    teamMemberLimit: number;
  };
}

interface PaymentMethod {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
}

const Subscription: React.FC = () => {
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    fetchSubscriptionData();
  }, []);

  const fetchSubscriptionData = async () => {
    try {
      // Mock data - in real implementation, fetch from API
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      setSubscription({
        id: 'sub_1234567890',
        planName: 'Professional',
        status: 'active',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        cancelAtPeriodEnd: false,
        price: 39,
        currency: 'usd',
        interval: 'month',
        usage: {
          contentGenerated: 87,
          contentLimit: 200,
          teamMembers: 2,
          teamMemberLimit: 3
        }
      });
      
      setPaymentMethods([
        {
          id: 'pm_1234567890',
          brand: 'visa',
          last4: '4242',
          expMonth: 12,
          expYear: 2025,
          isDefault: true
        }
      ]);
    } catch (error) {
      console.error('Failed to fetch subscription data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!confirm('Are you sure you want to cancel your subscription? You\'ll continue to have access until the end of your current billing period.')) {
      return;
    }
    
    setActionLoading('cancel');
    try {
      // Mock API call
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      setSubscription(prev => prev ? {
        ...prev,
        cancelAtPeriodEnd: true
      } : null);
      
      alert('Subscription canceled successfully. You\'ll continue to have access until ' + subscription?.currentPeriodEnd);
    } catch (error) {
      console.error('Failed to cancel subscription:', error);
      alert('Failed to cancel subscription. Please try again.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReactivateSubscription = async () => {
    setActionLoading('reactivate');
    try {
      // Mock API call
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      setSubscription(prev => prev ? {
        ...prev,
        cancelAtPeriodEnd: false
      } : null);
      
      alert('Subscription reactivated successfully!');
    } catch (error) {
      console.error('Failed to reactivate subscription:', error);
      alert('Failed to reactivate subscription. Please try again.');
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      active: { color: 'bg-green-100 text-green-800', icon: CheckCircle, text: 'Active' },
      trialing: { color: 'bg-blue-100 text-blue-800', icon: Zap, text: 'Trial' },
      canceled: { color: 'bg-red-100 text-red-800', icon: AlertCircle, text: 'Canceled' },
      past_due: { color: 'bg-yellow-100 text-yellow-800', icon: AlertCircle, text: 'Past Due' }
    };
    
    const config = statusConfig[status as keyof typeof statusConfig];
    const Icon = config.icon;
    
    return (
      <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${config.color}`}>
        <Icon className="h-4 w-4 mr-1" />
        {config.text}
      </span>
    );
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (!subscription) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">No Active Subscription</h2>
          <p className="text-gray-600 mb-6">You don't have an active subscription. Choose a plan to get started.</p>
          <button className="bg-primary-600 text-white px-6 py-3 rounded-lg hover:bg-primary-700">
            View Plans
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Subscription Management</h1>
          <p className="text-gray-600 mt-2">Manage your subscription and billing information</p>
        </div>

        {/* Current Plan */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-gray-900">Current Plan</h2>
            {getStatusBadge(subscription.status)}
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">{subscription.planName}</h3>
              <p className="text-2xl font-bold text-gray-900 mb-1">
                ${subscription.price}
                <span className="text-base font-normal text-gray-600">/{subscription.interval}</span>
              </p>
              <p className="text-gray-600">
                Next billing: {formatDate(subscription.currentPeriodEnd)}
              </p>
              {subscription.cancelAtPeriodEnd && (
                <p className="text-red-600 mt-2 font-medium">
                  Subscription will end on {formatDate(subscription.currentPeriodEnd)}
                </p>
              )}
            </div>
            
            <div className="space-y-4">
              {!subscription.cancelAtPeriodEnd ? (
                <button
                  onClick={handleCancelSubscription}
                  disabled={actionLoading === 'cancel'}
                  className="w-full md:w-auto px-4 py-2 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50"
                >
                  {actionLoading === 'cancel' ? 'Canceling...' : 'Cancel Subscription'}
                </button>
              ) : (
                <button
                  onClick={handleReactivateSubscription}
                  disabled={actionLoading === 'reactivate'}
                  className="w-full md:w-auto px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
                >
                  {actionLoading === 'reactivate' ? 'Reactivating...' : 'Reactivate Subscription'}
                </button>
              )}
              <button className="w-full md:w-auto px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50">
                Change Plan
              </button>
            </div>
          </div>
        </div>

        {/* Usage */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Usage This Month</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="flex items-center mb-2">
                <Zap className="h-5 w-5 text-primary-600 mr-2" />
                <span className="font-medium text-gray-900">Content Generated</span>
              </div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl font-bold text-gray-900">
                  {subscription.usage.contentGenerated}
                </span>
                <span className="text-gray-600">
                  of {subscription.usage.contentLimit}
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-primary-600 h-2 rounded-full" 
                  style={{ width: `${(subscription.usage.contentGenerated / subscription.usage.contentLimit) * 100}%` }}
                ></div>
              </div>
            </div>
            
            <div>
              <div className="flex items-center mb-2">
                <Users className="h-5 w-5 text-primary-600 mr-2" />
                <span className="font-medium text-gray-900">Team Members</span>
              </div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl font-bold text-gray-900">
                  {subscription.usage.teamMembers}
                </span>
                <span className="text-gray-600">
                  of {subscription.usage.teamMemberLimit}
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-primary-600 h-2 rounded-full" 
                  style={{ width: `${(subscription.usage.teamMembers / subscription.usage.teamMemberLimit) * 100}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>

        {/* Payment Method */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Payment Method</h2>
          
          {paymentMethods.length > 0 ? (
            <div className="space-y-4">
              {paymentMethods.map((method) => (
                <div key={method.id} className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                  <div className="flex items-center">
                    <CreditCard className="h-6 w-6 text-gray-400 mr-3" />
                    <div>
                      <p className="font-medium text-gray-900">
                        {method.brand.toUpperCase()} •••• {method.last4}
                      </p>
                      <p className="text-gray-600 text-sm">
                        Expires {method.expMonth}/{method.expYear}
                      </p>
                    </div>
                    {method.isDefault && (
                      <span className="ml-3 bg-primary-100 text-primary-800 px-2 py-1 rounded text-xs font-medium">
                        Default
                      </span>
                    )}
                  </div>
                  <button className="text-primary-600 hover:text-primary-700 font-medium">
                    Update
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <CreditCard className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600 mb-4">No payment method on file</p>
              <button className="bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700">
                Add Payment Method
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Subscription;