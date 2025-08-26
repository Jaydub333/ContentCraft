import { Request, Response, NextFunction } from 'express';
import { loggerHelpers } from '@/utils/logger';

// Extend Request interface to include timing
declare global {
  namespace Express {
    interface Request {
      startTime?: number;
    }
  }
}

// Request logging middleware
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  // Record start time
  req.startTime = Date.now();

  // Skip logging for health checks and static assets
  const skipPaths = ['/health', '/favicon.ico', '/robots.txt'];
  const shouldSkip = skipPaths.some(path => req.path === path) || 
                    req.path.startsWith('/static/') ||
                    req.path.startsWith('/assets/');

  if (shouldSkip) {
    return next();
  }

  // Log the request when response finishes
  const originalSend = res.send;
  res.send = function(body) {
    const duration = Date.now() - (req.startTime || Date.now());
    
    // Log the request
    loggerHelpers.logRequest(req, res, duration);
    
    // Call original send method
    return originalSend.call(this, body);
  };

  next();
};

export default requestLogger;