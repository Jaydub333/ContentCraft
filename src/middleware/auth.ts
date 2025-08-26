import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError } from '@/middleware/errorHandler';
import { loggerHelpers } from '@/utils/logger';
import { UserRole, SubscriptionTier } from '@prisma/client';

// Extend Request interface to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: UserRole;
        subscriptionTier: SubscriptionTier;
        isActive: boolean;
      };
    }
  }
}

// JWT payload interface
interface JWTPayload {
  userId: string;
  email: string;
  role: UserRole;
  subscriptionTier: SubscriptionTier;
  iat: number;
  exp: number;
}

// Authentication middleware
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Access token required', 401);
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Check if token is blacklisted (cached)
    const isBlacklisted = await cache.exists(`blacklist:${token}`);
    if (isBlacklisted) {
      throw new AppError('Token has been revoked', 401);
    }

    // Verify JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as JWTPayload;

    // Check if user exists and is active (with caching)
    const cacheKey = `user:${decoded.userId}`;
    let user = await cache.get(cacheKey);

    if (!user) {
      user = await db.user.findUnique({
        where: { id: decoded.userId },
        select: {
          id: true,
          email: true,
          role: true,
          subscriptionTier: true,
          isActive: true,
        },
      });

      if (user) {
        // Cache user for 15 minutes
        await cache.set(cacheKey, user, 900);
      }
    }

    if (!user) {
      throw new AppError('User not found', 401);
    }

    if (!user.isActive) {
      throw new AppError('Account has been deactivated', 401);
    }

    // Attach user to request
    req.user = user;

    // Log authentication event
    loggerHelpers.logAuth('token_validated', user.id, user.email, req.ip);

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      loggerHelpers.logAuth('invalid_token', undefined, undefined, req.ip, error);
      next(new AppError('Invalid token', 401));
    } else if (error instanceof jwt.TokenExpiredError) {
      loggerHelpers.logAuth('token_expired', undefined, undefined, req.ip, error);
      next(new AppError('Token expired', 401));
    } else {
      next(error);
    }
  }
};

// Optional authentication middleware (doesn't throw error if no token)
export const optionalAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    // Use the authenticate middleware logic but don't throw errors
    await authenticate(req, res, next);
  } catch (error) {
    // Continue without authentication
    next();
  }
};

// Role-based authorization middleware
export const authorize = (...roles: UserRole[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    if (!roles.includes(req.user.role)) {
      loggerHelpers.logSecurity(
        'unauthorized_access_attempt',
        'medium',
        {
          userId: req.user.id,
          userRole: req.user.role,
          requiredRoles: roles,
          endpoint: req.originalUrl,
          method: req.method
        }
      );
      throw new AppError('Insufficient permissions', 403);
    }

    next();
  };
};

// Subscription tier authorization middleware
export const requireSubscription = (...tiers: SubscriptionTier[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    if (!tiers.includes(req.user.subscriptionTier)) {
      throw new AppError(
        `This feature requires ${tiers.join(' or ')} subscription`,
        402
      );
    }

    next();
  };
};

// Admin only middleware
export const adminOnly = authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN);

// Super admin only middleware
export const superAdminOnly = authorize(UserRole.SUPER_ADMIN);

// Paid subscription middleware
export const paidSubscription = requireSubscription(
  SubscriptionTier.STARTER,
  SubscriptionTier.PROFESSIONAL,
  SubscriptionTier.ENTERPRISE
);

// Professional or higher subscription middleware
export const professionalSubscription = requireSubscription(
  SubscriptionTier.PROFESSIONAL,
  SubscriptionTier.ENTERPRISE
);

// Enterprise subscription middleware
export const enterpriseSubscription = requireSubscription(SubscriptionTier.ENTERPRISE);

// Rate limiting by user ID
export const userRateLimit = (maxRequests: number, windowMs: number) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      return next();
    }

    const key = `rate_limit:user:${req.user.id}`;
    const current = await cache.incr(key, Math.ceil(windowMs / 1000));

    if (current > maxRequests) {
      throw new AppError(
        `Rate limit exceeded. Maximum ${maxRequests} requests per ${windowMs / 1000} seconds`,
        429
      );
    }

    // Add rate limit headers
    res.set({
      'X-RateLimit-Limit': maxRequests.toString(),
      'X-RateLimit-Remaining': Math.max(0, maxRequests - current).toString(),
      'X-RateLimit-Reset': new Date(Date.now() + windowMs).toISOString(),
    });

    next();
  };
};

// Content generation rate limiting based on subscription tier
export const contentGenerationRateLimit = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user) {
    throw new AppError('Authentication required', 401);
  }

  // Define limits per subscription tier (per hour)
  const limits = {
    [SubscriptionTier.FREE]: 5,
    [SubscriptionTier.STARTER]: 50,
    [SubscriptionTier.PROFESSIONAL]: 200,
    [SubscriptionTier.ENTERPRISE]: 1000,
  };

  const maxRequests = limits[req.user.subscriptionTier];
  const windowMs = 3600000; // 1 hour

  const key = `content_generation:${req.user.id}`;
  const current = await cache.incr(key, Math.ceil(windowMs / 1000));

  if (current > maxRequests) {
    throw new AppError(
      `Content generation limit exceeded. Your ${req.user.subscriptionTier} plan allows ${maxRequests} generations per hour`,
      429
    );
  }

  // Add rate limit headers
  res.set({
    'X-ContentGeneration-Limit': maxRequests.toString(),
    'X-ContentGeneration-Remaining': Math.max(0, maxRequests - current).toString(),
    'X-ContentGeneration-Reset': new Date(Date.now() + windowMs).toISOString(),
  });

  next();
};

export default authenticate;