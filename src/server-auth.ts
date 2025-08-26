import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import dotenv from 'dotenv';
import { logger } from './utils/logger';
import { paymentRoutes } from './routes/payments';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Basic middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// API routes
app.get('/api/v1/status', (req, res) => {
  res.json({ 
    message: 'ContentCraft AI Backend is running!',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// Simple authentication endpoints for testing
app.post('/api/v1/auth/register', async (req, res) => {
  try {
    const { email, password, firstName, lastName } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Mock successful registration
    const mockUser = {
      id: 'user_' + Date.now(),
      email: email.toLowerCase(),
      firstName: firstName || '',
      lastName: lastName || '',
      role: 'USER',
      subscriptionTier: 'FREE',
      createdAt: new Date().toISOString()
    };

    // Mock JWT tokens
    const mockAccessToken = 'mock_access_token_' + Date.now();
    const mockRefreshToken = 'mock_refresh_token_' + Date.now();

    res.status(201).json({
      message: 'User registered successfully',
      user: mockUser,
      tokens: {
        accessToken: mockAccessToken,
        refreshToken: mockRefreshToken,
        expiresIn: '24h'
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Failed to register user' });
  }
});

app.post('/api/v1/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Mock successful login
    const mockUser = {
      id: 'user_' + Date.now(),
      email: email.toLowerCase(),
      firstName: 'Demo',
      lastName: 'User',
      role: 'USER',
      subscriptionTier: 'FREE',
      lastLoginAt: new Date().toISOString()
    };

    // Mock JWT tokens
    const mockAccessToken = 'mock_access_token_' + Date.now();
    const mockRefreshToken = 'mock_refresh_token_' + Date.now();

    res.json({
      message: 'Login successful',
      user: mockUser,
      tokens: {
        accessToken: mockAccessToken,
        refreshToken: mockRefreshToken,
        expiresIn: '24h'
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Failed to login' });
  }
});

app.post('/api/v1/auth/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    // Mock token refresh
    const mockAccessToken = 'mock_access_token_' + Date.now();
    const mockRefreshToken = 'mock_refresh_token_' + Date.now();

    res.json({
      message: 'Token refreshed successfully',
      tokens: {
        accessToken: mockAccessToken,
        refreshToken: mockRefreshToken,
        expiresIn: '24h'
      }
    });
  } catch (error) {
    console.error('Token refresh error:', error);
    return res.status(500).json({ error: 'Failed to refresh token' });
  }
});

// Payment routes
app.use('/api/v1/payments', paymentRoutes);

// Simple demo content generation endpoint
app.post('/api/v1/content/demo/generate', async (req, res) => {
  try {
    const { prompt } = req.body;
    
    if (!prompt || prompt.length < 10) {
      return res.status(400).json({ error: 'Prompt must be at least 10 characters long' });
    }

    // Simple mock response for now
    const mockContent = `Here's your AI-generated content based on the prompt: "${prompt}"\n\nThis is a demo response. In a full implementation, this would connect to OpenAI or another AI service to generate actual content based on your specifications.\n\nContent Type: Blog Post\nTone: Professional\nLength: Medium\n\nGenerated at: ${new Date().toISOString()}`;

    res.json({
      success: true,
      content: mockContent,
      metadata: {
        prompt,
        contentType: 'blog-post',
        tone: 'professional',
        length: 'medium',
        generatedAt: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Content generation error:', error);
    return res.status(500).json({ error: 'Failed to generate content' });
  }
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`🚀 ContentCraft AI Backend server running on port ${PORT}`);
  logger.info(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
  logger.info(`🌐 Health check: http://localhost:${PORT}/health`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});