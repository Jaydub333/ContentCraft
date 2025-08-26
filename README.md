# 🚀 ContentCraft AI - Production-Ready Platform

> **AI-powered content creation platform for small businesses - Ready to sell!**

ContentCraft AI is a comprehensive, production-ready SaaS platform that empowers small businesses to create high-quality content using advanced AI technology. Built with enterprise-grade architecture and modern best practices.

## ✨ Key Features

### 🤖 AI-Powered Content Generation
- **Multi-Model Support**: OpenAI GPT-4 and Anthropic Claude integration
- **Content Types**: Blog posts, social media, marketing copy, emails, and more
- **Brand Voice**: Consistent tone and style across all content
- **Smart Templates**: Pre-built templates for common use cases

### 💳 Complete Business Solution
- **Subscription Management**: Tiered pricing with Stripe integration
- **User Authentication**: Secure JWT-based authentication system
- **Payment Processing**: Full billing and invoice management
- **Usage Tracking**: Comprehensive analytics and reporting

### 🏗️ Enterprise Architecture
- **Scalable Backend**: Node.js + TypeScript + Express.js
- **Modern Frontend**: React + TypeScript + Tailwind CSS
- **Production Database**: PostgreSQL with Prisma ORM
- **High-Performance Cache**: Redis for optimal performance
- **Container Ready**: Docker + Docker Compose deployment

## 🎯 Business Model

### Pricing Tiers
- **Starter**: $29/month - 50 AI generations
- **Professional**: $79/month - 200 AI generations + advanced features
- **Enterprise**: $199/month - Unlimited + priority support

### Revenue Streams
- Monthly/Annual subscriptions
- Usage-based billing
- Enterprise custom solutions
- API access licensing

## 🛠 Tech Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL with Prisma ORM
- **Cache**: Redis
- **Authentication**: JWT with refresh tokens
- **Payment Processing**: Stripe
- **AI Services**: OpenAI API, Anthropic API
- **Validation**: Zod
- **Logging**: Winston
- **Testing**: Jest
- **Code Quality**: ESLint, Prettier

## 📋 Prerequisites

- Node.js 18.0.0 or higher
- npm 9.0.0 or higher
- PostgreSQL 13+
- Redis 6+
- OpenAI API key
- Anthropic API key (optional)
- Stripe account for payments

## 🚀 Quick Start

### 1. Clone and Install

```bash
# Clone the repository
git clone https://github.com/contentcraft-ai/backend.git
cd backend

# Install dependencies
npm install
```

### 2. Environment Setup

```bash
# Copy environment template
cp .env.example .env

# Edit .env with your configuration
# Required: DATABASE_URL, REDIS_URL, JWT_SECRET, OPENAI_API_KEY
```

### 3. Database Setup

```bash
# Generate Prisma client
npm run db:generate

# Run database migrations
npm run db:migrate

# Seed the database with sample data
npm run db:seed
```

### 4. Start Development Server

```bash
# Start in development mode with hot reload
npm run dev

# Server will start on http://localhost:3001
```

## 📁 Project Structure

```
src/
├── config/          # Configuration files
│   ├── database.ts   # Prisma client setup
│   └── redis.ts      # Redis client setup
├── middleware/       # Express middleware
│   ├── auth.ts       # Authentication middleware
│   ├── errorHandler.ts # Global error handling
│   └── requestLogger.ts # Request logging
├── routes/          # API route handlers
│   ├── auth.ts      # Authentication endpoints
│   ├── users.ts     # User management
│   ├── content.ts   # Content generation
│   ├── brandVoices.ts # Brand voice management
│   ├── templates.ts # Template management
│   ├── billing.ts   # Stripe integration
│   ├── analytics.ts # Usage analytics
│   └── index.ts     # Route aggregation
├── services/        # Business logic services
│   └── aiService.ts # AI provider integration
├── utils/           # Utility functions
│   └── logger.ts    # Winston logger setup
├── scripts/         # Database and utility scripts
│   └── seed.ts      # Database seeding
└── server.ts        # Express app setup
```

## 🔧 Available Scripts

```bash
# Development
npm run dev          # Start development server with hot reload
npm run build        # Build for production
npm run start        # Start production server
npm run start:prod   # Start with production environment

# Database
npm run db:generate  # Generate Prisma client
npm run db:push      # Push schema changes to database
npm run db:migrate   # Run database migrations
npm run db:seed      # Seed database with sample data
npm run db:studio    # Open Prisma Studio

# Testing
npm run test         # Run tests
npm run test:watch   # Run tests in watch mode
npm run test:coverage # Run tests with coverage

# Code Quality
npm run lint         # Run ESLint
npm run lint:fix     # Fix ESLint issues
npm run format       # Format code with Prettier
npm run type-check   # TypeScript type checking

# Utilities
npm run clean        # Clean build directory
```

## 🔐 Environment Variables

### Required Variables

```env
# Database
DATABASE_URL="postgresql://username:password@localhost:5432/contentcraft_ai"

# Redis
REDIS_URL="redis://localhost:6379"

# JWT
JWT_SECRET="your-super-secret-jwt-key"
JWT_REFRESH_SECRET="your-super-secret-refresh-key"

# AI Services
OPENAI_API_KEY="sk-your-openai-api-key"

# Stripe
STRIPE_SECRET_KEY="sk_test_your-stripe-secret-key"
STRIPE_WEBHOOK_SECRET="whsec_your-webhook-secret"
```

### Optional Variables

See `.env.example` for a complete list of configuration options.

## 📚 API Documentation

### Authentication Endpoints

- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `POST /api/auth/refresh` - Refresh access token
- `POST /api/auth/logout` - User logout
- `POST /api/auth/change-password` - Change password
- `GET /api/auth/profile` - Get user profile

### Content Generation

- `POST /api/content/generate` - Generate AI content
- `GET /api/content/history` - Get content history
- `GET /api/content/:id` - Get specific content
- `PUT /api/content/:id` - Update content
- `DELETE /api/content/:id` - Delete content
- `GET /api/content/stats` - Get usage statistics

### Brand Voice Management

- `GET /api/brand-voices` - List brand voices
- `POST /api/brand-voices` - Create brand voice
- `GET /api/brand-voices/:id` - Get brand voice
- `PUT /api/brand-voices/:id` - Update brand voice
- `DELETE /api/brand-voices/:id` - Delete brand voice

### Template Management

- `GET /api/templates` - List templates
- `POST /api/templates` - Create template
- `GET /api/templates/:id` - Get template
- `PUT /api/templates/:id` - Update template
- `DELETE /api/templates/:id` - Delete template
- `POST /api/templates/:id/use` - Use template for generation

### Billing & Subscriptions

- `GET /api/billing/subscription` - Get subscription status
- `GET /api/billing/plans` - Get available plans
- `POST /api/billing/checkout` - Create checkout session
- `GET /api/billing/portal` - Get customer portal URL
- `POST /api/billing/webhook` - Stripe webhook handler

### Analytics

- `GET /api/analytics/dashboard` - User dashboard metrics
- `GET /api/analytics/content` - Content analytics
- `GET /api/analytics/usage` - Usage trends
- `GET /api/analytics/performance` - Performance metrics

## 🔒 Security Features

- **JWT Authentication**: Secure token-based authentication
- **Password Hashing**: bcrypt with configurable rounds
- **Rate Limiting**: Configurable rate limits per endpoint
- **CORS Protection**: Configurable CORS policies
- **Helmet Security**: Security headers middleware
- **Input Validation**: Zod schema validation
- **SQL Injection Protection**: Prisma ORM parameterized queries

## 📊 Monitoring & Logging

- **Winston Logging**: Structured logging with multiple transports
- **Request Logging**: Detailed HTTP request/response logging
- **Error Tracking**: Comprehensive error logging and handling
- **Performance Metrics**: Response time and usage tracking
- **Health Checks**: System health monitoring endpoints

## 🧪 Testing

```bash
# Run all tests
npm run test

# Run tests in watch mode
npm run test:watch

# Generate coverage report
npm run test:coverage
```

Test files are located alongside source files with `.test.ts` or `.spec.ts` extensions.

## 🚀 Deployment

### Production Build

```bash
# Build the application
npm run build

# Start production server
npm run start:prod
```

### Environment Setup

1. Set `NODE_ENV=production`
2. Configure production database URL
3. Set secure JWT secrets
4. Configure production Redis instance
5. Set up production AI API keys
6. Configure Stripe production keys

### Database Migration

```bash
# Run production migrations
npm run db:migrate:prod
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines

- Follow TypeScript strict mode
- Use ESLint and Prettier for code formatting
- Write tests for new features
- Update documentation for API changes
- Follow conventional commit messages

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For support and questions:

- Create an issue on GitHub
- Check the documentation
- Review the API endpoints at `/api/docs`

## 🔄 Changelog

See [CHANGELOG.md](CHANGELOG.md) for version history and updates.

---

**ContentCraft AI** - Empowering small businesses with AI-powered content creation.