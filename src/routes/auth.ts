import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '@/config/database';
import { cache } from '@/config/redis';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { authenticate } from '@/middleware/auth';
import { loggerHelpers } from '@/utils/logger';
import { UserRole, SubscriptionTier } from '@prisma/client';

const router = express.Router();

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  firstName: z.string().min(1, 'First name is required').optional(),
  lastName: z.string().min(1, 'Last name is required').optional(),
  company: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(1, 'Password is required'),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

// JWT helper functions
const generateTokens = (user: any) => {
  const payload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    subscriptionTier: user.subscriptionTier,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET!, {
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
  });

  const refreshToken = jwt.sign(
    { userId: user.id },
    process.env.JWT_REFRESH_SECRET!,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );

  return { accessToken, refreshToken };
};

// Register new user
router.post('/register', asyncHandler(async (req, res) => {
  const validatedData = registerSchema.parse(req.body);

  // Check if user already exists
  const existingUser = await db.user.findUnique({
    where: { email: validatedData.email.toLowerCase() },
  });

  if (existingUser) {
    throw new AppError('User with this email already exists', 409);
  }

  // Hash password
  const saltRounds = 12;
  const hashedPassword = await bcrypt.hash(validatedData.password, saltRounds);

  // Create user
  const user = await db.user.create({
    data: {
      email: validatedData.email.toLowerCase(),
      password: hashedPassword,
      firstName: validatedData.firstName,
      lastName: validatedData.lastName,
      company: validatedData.company,
      role: UserRole.USER,
      subscriptionTier: SubscriptionTier.FREE,
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      company: true,
      role: true,
      subscriptionTier: true,
      createdAt: true,
    },
  });

  // Generate tokens
  const { accessToken, refreshToken } = generateTokens(user);

  // Store refresh token in database
  await db.refreshToken.create({
    data: {
      token: refreshToken,
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    },
  });

  // Log registration event
  loggerHelpers.logAuth('user_registered', user.id, user.email, req.ip);
  loggerHelpers.logBusiness('user_signup', user.id, {
    subscriptionTier: user.subscriptionTier,
    company: user.company,
  });

  res.status(201).json({
    message: 'User registered successfully',
    user,
    tokens: {
      accessToken,
      refreshToken,
      expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    },
  });
}));

// Login user
router.post('/login', asyncHandler(async (req, res) => {
  const validatedData = loginSchema.parse(req.body);

  // Find user
  const user = await db.user.findUnique({
    where: { email: validatedData.email.toLowerCase() },
  });

  if (!user) {
    loggerHelpers.logAuth('login_failed', undefined, validatedData.email, req.ip, 
      new Error('User not found'));
    throw new AppError('Invalid email or password', 401);
  }

  // Check if user is active
  if (!user.isActive) {
    loggerHelpers.logAuth('login_failed', user.id, user.email, req.ip, 
      new Error('Account deactivated'));
    throw new AppError('Account has been deactivated', 401);
  }

  // Verify password
  const isPasswordValid = await bcrypt.compare(validatedData.password, user.password);
  if (!isPasswordValid) {
    loggerHelpers.logAuth('login_failed', user.id, user.email, req.ip, 
      new Error('Invalid password'));
    throw new AppError('Invalid email or password', 401);
  }

  // Update last login
  await db.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  // Generate tokens
  const { accessToken, refreshToken } = generateTokens(user);

  // Store refresh token in database
  await db.refreshToken.create({
    data: {
      token: refreshToken,
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    },
  });

  // Remove password from response
  const { password, ...userWithoutPassword } = user;

  // Log successful login
  loggerHelpers.logAuth('user_login', user.id, user.email, req.ip);

  res.json({
    message: 'Login successful',
    user: userWithoutPassword,
    tokens: {
      accessToken,
      refreshToken,
      expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    },
  });
}));

// Refresh access token
router.post('/refresh', asyncHandler(async (req, res) => {
  const validatedData = refreshTokenSchema.parse(req.body);

  // Verify refresh token
  let decoded;
  try {
    decoded = jwt.verify(validatedData.refreshToken, process.env.JWT_REFRESH_SECRET!) as any;
  } catch (error) {
    throw new AppError('Invalid refresh token', 401);
  }

  // Check if refresh token exists in database
  const storedToken = await db.refreshToken.findUnique({
    where: { token: validatedData.refreshToken },
    include: { user: true },
  });

  if (!storedToken || storedToken.expiresAt < new Date()) {
    throw new AppError('Refresh token expired or invalid', 401);
  }

  // Check if user is still active
  if (!storedToken.user.isActive) {
    throw new AppError('Account has been deactivated', 401);
  }

  // Generate new tokens
  const { accessToken, refreshToken: newRefreshToken } = generateTokens(storedToken.user);

  // Update refresh token in database
  await db.refreshToken.update({
    where: { id: storedToken.id },
    data: {
      token: newRefreshToken,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    },
  });

  // Log token refresh
  loggerHelpers.logAuth('token_refreshed', storedToken.user.id, storedToken.user.email, req.ip);

  res.json({
    message: 'Token refreshed successfully',
    tokens: {
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    },
  });
}));

// Logout user
router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.substring(7); // Remove 'Bearer ' prefix

  if (token) {
    // Add token to blacklist (cache for remaining TTL)
    const decoded = jwt.decode(token) as any;
    if (decoded?.exp) {
      const ttl = decoded.exp - Math.floor(Date.now() / 1000);
      if (ttl > 0) {
        await cache.set(`blacklist:${token}`, true, ttl);
      }
    }
  }

  // Remove all refresh tokens for this user
  await db.refreshToken.deleteMany({
    where: { userId: req.user!.id },
  });

  // Clear user cache
  await cache.del(`user:${req.user!.id}`);

  // Log logout event
  loggerHelpers.logAuth('user_logout', req.user!.id, req.user!.email, req.ip);

  res.json({ message: 'Logout successful' });
}));

// Change password
router.post('/change-password', authenticate, asyncHandler(async (req, res) => {
  const validatedData = changePasswordSchema.parse(req.body);

  // Get current user with password
  const user = await db.user.findUnique({
    where: { id: req.user!.id },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  // Verify current password
  const isCurrentPasswordValid = await bcrypt.compare(
    validatedData.currentPassword,
    user.password
  );

  if (!isCurrentPasswordValid) {
    loggerHelpers.logAuth('password_change_failed', user.id, user.email, req.ip, 
      new Error('Invalid current password'));
    throw new AppError('Current password is incorrect', 401);
  }

  // Hash new password
  const saltRounds = 12;
  const hashedNewPassword = await bcrypt.hash(validatedData.newPassword, saltRounds);

  // Update password
  await db.user.update({
    where: { id: user.id },
    data: { password: hashedNewPassword },
  });

  // Invalidate all existing refresh tokens
  await db.refreshToken.deleteMany({
    where: { userId: user.id },
  });

  // Clear user cache
  await cache.del(`user:${user.id}`);

  // Log password change
  loggerHelpers.logAuth('password_changed', user.id, user.email, req.ip);
  loggerHelpers.logSecurity('password_change', 'low', {
    userId: user.id,
    email: user.email,
    ip: req.ip,
  });

  res.json({ message: 'Password changed successfully' });
}));

// Get current user profile
router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const user = await db.user.findUnique({
    where: { id: req.user!.id },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      company: true,
      role: true,
      subscriptionTier: true,
      isActive: true,
      emailVerified: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  res.json({ user });
}));

// Verify email endpoint (placeholder)
router.post('/verify-email', asyncHandler(async (req, res) => {
  // TODO: Implement email verification logic
  res.json({ message: 'Email verification endpoint - to be implemented' });
}));

// Request password reset (placeholder)
router.post('/forgot-password', asyncHandler(async (req, res) => {
  // TODO: Implement password reset logic
  res.json({ message: 'Password reset endpoint - to be implemented' });
}));

export { router as authRoutes };
export default router;