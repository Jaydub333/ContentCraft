import { Request, Response, NextFunction } from 'express';
import { logger } from '@/utils/logger';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

// Custom error class
export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;
  public code?: string;

  constructor(message: string, statusCode: number = 500, isOperational: boolean = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.name = this.constructor.name;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Error response interface
interface ErrorResponse {
  error: {
    message: string;
    code?: string;
    details?: any;
    stack?: string;
  };
  timestamp: string;
  path: string;
  method: string;
}

// Handle Zod validation errors
function handleZodError(error: ZodError): AppError {
  const message = error.errors
    .map(err => `${err.path.join('.')}: ${err.message}`)
    .join(', ');
  
  return new AppError(`Validation error: ${message}`, 400);
}

// Handle Prisma errors
function handlePrismaError(error: Prisma.PrismaClientKnownRequestError): AppError {
  switch (error.code) {
    case 'P2002':
      // Unique constraint violation
      const field = error.meta?.target as string[];
      return new AppError(
        `Duplicate value for ${field?.join(', ') || 'field'}. This value already exists.`,
        409
      );
    
    case 'P2025':
      // Record not found
      return new AppError('Record not found', 404);
    
    case 'P2003':
      // Foreign key constraint violation
      return new AppError('Related record not found', 400);
    
    case 'P2014':
      // Required relation violation
      return new AppError('Invalid data: missing required relation', 400);
    
    case 'P2021':
      // Table does not exist
      return new AppError('Database configuration error', 500);
    
    case 'P2022':
      // Column does not exist
      return new AppError('Database schema error', 500);
    
    default:
      logger.error('Unhandled Prisma error:', {
        code: error.code,
        message: error.message,
        meta: error.meta
      });
      return new AppError('Database operation failed', 500);
  }
}

// Handle JWT errors
function handleJWTError(error: Error): AppError {
  if (error.name === 'JsonWebTokenError') {
    return new AppError('Invalid token', 401);
  }
  
  if (error.name === 'TokenExpiredError') {
    return new AppError('Token expired', 401);
  }
  
  if (error.name === 'NotBeforeError') {
    return new AppError('Token not active', 401);
  }
  
  return new AppError('Authentication failed', 401);
}

// Handle Stripe errors
function handleStripeError(error: any): AppError {
  switch (error.type) {
    case 'StripeCardError':
      return new AppError(`Payment failed: ${error.message}`, 402);
    
    case 'StripeRateLimitError':
      return new AppError('Too many requests to payment processor', 429);
    
    case 'StripeInvalidRequestError':
      return new AppError('Invalid payment request', 400);
    
    case 'StripeAPIError':
      return new AppError('Payment processor error', 502);
    
    case 'StripeConnectionError':
      return new AppError('Payment processor unavailable', 503);
    
    case 'StripeAuthenticationError':
      return new AppError('Payment authentication failed', 500);
    
    default:
      return new AppError('Payment processing error', 500);
  }
}

// Main error handler middleware
export const errorHandler = (
  error: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let appError: AppError;

  // Handle different types of errors
  if (error instanceof AppError) {
    appError = error;
  } else if (error instanceof ZodError) {
    appError = handleZodError(error);
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    appError = handlePrismaError(error);
  } else if (error.name?.includes('JWT') || error.name?.includes('Token')) {
    appError = handleJWTError(error);
  } else if (error.constructor.name?.includes('Stripe')) {
    appError = handleStripeError(error);
  } else {
    // Generic error
    appError = new AppError(
      process.env.NODE_ENV === 'production' 
        ? 'Something went wrong' 
        : error.message,
      500,
      false
    );
  }

  // Log the error
  const errorLog = {
    message: appError.message,
    statusCode: appError.statusCode,
    stack: appError.stack,
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: (req as any).user?.id || 'anonymous',
    timestamp: new Date().toISOString()
  };

  if (appError.statusCode >= 500) {
    logger.error('Server Error:', errorLog);
  } else {
    logger.warn('Client Error:', errorLog);
  }

  // Prepare error response
  const errorResponse: ErrorResponse = {
    error: {
      message: appError.message,
      code: appError.code
    },
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
    method: req.method
  };

  // Add stack trace in development
  if (process.env.NODE_ENV === 'development') {
    errorResponse.error.stack = appError.stack;
  }

  // Add error details for validation errors
  if (error instanceof ZodError) {
    errorResponse.error.details = error.errors;
  }

  // Send error response
  res.status(appError.statusCode).json(errorResponse);
};

// Async error wrapper
export const asyncHandler = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Not found handler
export const notFoundHandler = (req: Request, res: Response, next: NextFunction) => {
  const error = new AppError(`Route ${req.originalUrl} not found`, 404);
  next(error);
};

export default errorHandler;