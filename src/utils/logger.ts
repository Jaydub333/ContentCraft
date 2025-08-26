import winston from 'winston';
import path from 'path';
import fs from 'fs';

// Ensure logs directory exists
const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Custom log format
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.prettyPrint()
);

// Console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({
    format: 'HH:mm:ss'
  }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    
    // Add metadata if present
    if (Object.keys(meta).length > 0) {
      msg += ` ${JSON.stringify(meta, null, 2)}`;
    }
    
    return msg;
  })
);

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  defaultMeta: {
    service: 'contentcraft-api',
    environment: process.env.NODE_ENV || 'development'
  },
  transports: [
    // Error log file
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    
    // Combined log file
    new winston.transports.File({
      filename: path.join(logsDir, 'combined.log'),
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
  ],
  
  // Handle uncaught exceptions
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log')
    })
  ],
  
  // Handle unhandled promise rejections
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log')
    })
  ]
});

// Add console transport for development
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: consoleFormat
  }));
}

// Helper functions for structured logging
export const loggerHelpers = {
  // Log API requests
  logRequest: (req: any, res: any, duration: number) => {
    logger.info('API Request', {
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      userId: req.user?.id || 'anonymous'
    });
  },

  // Log database operations
  logDatabase: (operation: string, table: string, duration: number, error?: any) => {
    if (error) {
      logger.error('Database Error', {
        operation,
        table,
        duration: `${duration}ms`,
        error: error.message,
        stack: error.stack
      });
    } else {
      logger.debug('Database Operation', {
        operation,
        table,
        duration: `${duration}ms`
      });
    }
  },

  // Log AI API calls
  logAICall: (provider: string, model: string, tokensUsed: number, duration: number, error?: any) => {
    if (error) {
      logger.error('AI API Error', {
        provider,
        model,
        tokensUsed,
        duration: `${duration}ms`,
        error: error.message
      });
    } else {
      logger.info('AI API Call', {
        provider,
        model,
        tokensUsed,
        duration: `${duration}ms`
      });
    }
  },

  // Log authentication events
  logAuth: (event: string, userId?: string, email?: string, ip?: string, error?: any) => {
    const logData = {
      event,
      userId,
      email,
      ip,
      timestamp: new Date().toISOString()
    };

    if (error) {
      logger.warn('Authentication Event', {
        ...logData,
        error: error.message
      });
    } else {
      logger.info('Authentication Event', logData);
    }
  },

  // Log business events
  logBusiness: (event: string, userId: string, data: any) => {
    logger.info('Business Event', {
      event,
      userId,
      data,
      timestamp: new Date().toISOString()
    });
  },

  // Log security events
  logSecurity: (event: string, severity: 'low' | 'medium' | 'high' | 'critical', details: any) => {
    logger.warn('Security Event', {
      event,
      severity,
      details,
      timestamp: new Date().toISOString()
    });
  },

  // Log performance metrics
  logPerformance: (metric: string, value: number, unit: string, context?: any) => {
    logger.info('Performance Metric', {
      metric,
      value,
      unit,
      context,
      timestamp: new Date().toISOString()
    });
  }
};

// Create child logger for specific modules
export const createModuleLogger = (module: string) => {
  return logger.child({ module });
};

// Export the main logger
export { logger };
export default logger;