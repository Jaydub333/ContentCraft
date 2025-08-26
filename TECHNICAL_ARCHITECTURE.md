# ContentCraft AI - Technical Architecture

## System Overview

### Architecture Pattern
**Microservices Architecture** with API Gateway pattern
- Scalable and maintainable
- Independent service deployment
- Technology diversity where needed
- Clear separation of concerns

### High-Level Architecture
```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   React SPA     │────│   API Gateway    │────│   Auth Service  │
│   (Frontend)    │    │   (Express.js)   │    │   (JWT + OAuth) │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │
                ┌───────────────┼───────────────┐
                │               │               │
        ┌───────▼──────┐ ┌──────▼──────┐ ┌─────▼─────┐
        │ Content Gen  │ │ User Mgmt   │ │ Analytics │
        │ Service      │ │ Service     │ │ Service   │
        └──────────────┘ └─────────────┘ └───────────┘
                │               │               │
        ┌───────▼──────┐ ┌──────▼──────┐ ┌─────▼─────┐
        │ AI APIs      │ │ PostgreSQL  │ │ ClickHouse│
        │ (OpenAI)     │ │ Database    │ │ (Analytics)│
        └──────────────┘ └─────────────┘ └───────────┘
```

## Technology Stack

### Frontend
- **Framework:** React 18 with TypeScript
- **State Management:** Zustand (lightweight, modern)
- **UI Library:** Tailwind CSS + Headless UI
- **Build Tool:** Vite (fast development and builds)
- **Routing:** React Router v6
- **HTTP Client:** Axios with interceptors
- **Form Handling:** React Hook Form + Zod validation
- **Rich Text Editor:** Tiptap (for content editing)

### Backend
- **Runtime:** Node.js 20 LTS
- **Framework:** Express.js with TypeScript
- **API Documentation:** Swagger/OpenAPI 3.0
- **Validation:** Zod (shared with frontend)
- **Authentication:** JWT + Passport.js
- **Rate Limiting:** express-rate-limit + Redis
- **File Upload:** Multer + AWS S3
- **Caching:** Redis for session and API caching

### Database
- **Primary:** PostgreSQL 15 (ACID compliance, JSON support)
- **Cache:** Redis 7 (sessions, rate limiting, job queues)
- **Analytics:** ClickHouse (future - for usage analytics)
- **File Storage:** AWS S3 (generated content, user uploads)

### AI & External Services
- **Text Generation:** OpenAI GPT-4 API
- **Content Refinement:** Anthropic Claude API (backup/comparison)
- **Image Generation:** DALL-E 3 API
- **Email Service:** SendGrid API
- **Payment Processing:** Stripe API
- **Social Media:** Meta Graph API, Twitter API v2

### DevOps & Infrastructure
- **Hosting:** Vercel (frontend) + Railway/Render (backend)
- **Database Hosting:** Supabase or Neon (managed PostgreSQL)
- **CDN:** Cloudflare (static assets, DDoS protection)
- **Monitoring:** Sentry (error tracking) + Uptime Robot
- **CI/CD:** GitHub Actions
- **Environment Management:** Docker containers

## Database Schema

### Core Tables

```sql
-- Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    company_name VARCHAR(200),
    industry VARCHAR(100),
    subscription_tier VARCHAR(50) DEFAULT 'starter',
    subscription_status VARCHAR(50) DEFAULT 'active',
    stripe_customer_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Content generations table
CREATE TABLE content_generations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    content_type VARCHAR(50) NOT NULL, -- 'blog', 'social', 'email', etc.
    prompt TEXT NOT NULL,
    generated_content TEXT NOT NULL,
    word_count INTEGER NOT NULL,
    ai_model VARCHAR(50) NOT NULL, -- 'gpt-4', 'claude-3', etc.
    generation_time_ms INTEGER,
    user_rating INTEGER CHECK (user_rating >= 1 AND user_rating <= 5),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Brand voice profiles
CREATE TABLE brand_voices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    sample_content TEXT NOT NULL,
    tone_keywords TEXT[], -- ['professional', 'friendly', 'casual']
    industry_context TEXT,
    is_default BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Content templates
CREATE TABLE content_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    category VARCHAR(100) NOT NULL, -- 'blog', 'social', 'email'
    industry VARCHAR(100), -- NULL for general templates
    prompt_template TEXT NOT NULL,
    example_output TEXT,
    is_premium BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Usage tracking
CREATE TABLE usage_tracking (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    resource_type VARCHAR(50) NOT NULL, -- 'words', 'images', 'api_calls'
    amount INTEGER NOT NULL,
    billing_period DATE NOT NULL, -- YYYY-MM-01 format
    created_at TIMESTAMP DEFAULT NOW()
);

-- Subscription plans
CREATE TABLE subscription_plans (
    id VARCHAR(50) PRIMARY KEY, -- 'starter', 'professional', 'agency'
    name VARCHAR(100) NOT NULL,
    price_monthly INTEGER NOT NULL, -- in cents
    word_limit INTEGER NOT NULL,
    image_limit INTEGER NOT NULL,
    features JSONB NOT NULL,
    is_active BOOLEAN DEFAULT TRUE
);
```

### Indexes for Performance
```sql
-- User lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_stripe_customer ON users(stripe_customer_id);

-- Content generation queries
CREATE INDEX idx_content_user_created ON content_generations(user_id, created_at DESC);
CREATE INDEX idx_content_type_created ON content_generations(content_type, created_at DESC);

-- Usage tracking
CREATE INDEX idx_usage_user_period ON usage_tracking(user_id, billing_period);

-- Brand voice lookups
CREATE INDEX idx_brand_voice_user ON brand_voices(user_id);
```

## API Design

### RESTful API Structure

```typescript
// Base URL: https://api.contentcraft.ai/v1

// Authentication
POST /auth/register
POST /auth/login
POST /auth/refresh
POST /auth/logout
POST /auth/forgot-password
POST /auth/reset-password

// User Management
GET /users/profile
PUT /users/profile
GET /users/usage
GET /users/subscription

// Content Generation
POST /content/generate
GET /content/history
GET /content/:id
DELETE /content/:id
PUT /content/:id/rating

// Brand Voice
GET /brand-voices
POST /brand-voices
PUT /brand-voices/:id
DELETE /brand-voices/:id

// Templates
GET /templates
GET /templates/:category
GET /templates/:id

// Subscription & Billing
POST /billing/create-checkout-session
POST /billing/create-portal-session
POST /billing/webhook (Stripe webhooks)

// Analytics (Admin)
GET /analytics/usage
GET /analytics/users
GET /analytics/revenue
```

### Content Generation API Example

```typescript
// POST /content/generate
interface GenerateContentRequest {
  type: 'blog' | 'social' | 'email' | 'ad-copy' | 'product-description';
  prompt: string;
  brandVoiceId?: string;
  templateId?: string;
  options: {
    tone?: 'professional' | 'casual' | 'friendly' | 'authoritative';
    length?: 'short' | 'medium' | 'long';
    platform?: 'facebook' | 'instagram' | 'linkedin' | 'twitter';
    includeHashtags?: boolean;
    includeEmojis?: boolean;
  };
}

interface GenerateContentResponse {
  id: string;
  content: string;
  wordCount: number;
  generationTime: number;
  suggestions?: string[];
  seoScore?: number;
  readabilityScore?: number;
}
```

## Security Architecture

### Authentication & Authorization
- **JWT Tokens:** Access (15min) + Refresh (7 days)
- **Password Security:** bcrypt with salt rounds 12
- **OAuth Integration:** Google, Microsoft (future)
- **Rate Limiting:** 100 requests/hour per user, 10 content generations/hour
- **API Key Management:** For enterprise customers

### Data Protection
- **Encryption at Rest:** Database encryption (managed by provider)
- **Encryption in Transit:** TLS 1.3 for all API calls
- **PII Handling:** Minimal collection, GDPR compliance
- **AI Data:** No training on user content, immediate deletion after processing

### Input Validation & Sanitization
```typescript
// Zod schemas for validation
const ContentGenerationSchema = z.object({
  type: z.enum(['blog', 'social', 'email', 'ad-copy', 'product-description']),
  prompt: z.string().min(10).max(1000),
  brandVoiceId: z.string().uuid().optional(),
  options: z.object({
    tone: z.enum(['professional', 'casual', 'friendly', 'authoritative']).optional(),
    length: z.enum(['short', 'medium', 'long']).optional(),
    platform: z.enum(['facebook', 'instagram', 'linkedin', 'twitter']).optional(),
  })
});
```

## Performance & Scalability

### Caching Strategy
- **Redis Caching:** API responses (5min), user sessions, rate limiting
- **CDN Caching:** Static assets, generated images
- **Database Query Optimization:** Proper indexing, query analysis

### AI API Optimization
- **Prompt Engineering:** Efficient prompts to reduce token usage
- **Response Caching:** Cache similar prompts for 1 hour
- **Batch Processing:** Queue multiple requests for efficiency
- **Fallback Strategy:** Claude API if OpenAI fails

### Monitoring & Observability
```typescript
// Key metrics to track
const metrics = {
  // Performance
  apiResponseTime: 'avg response time < 500ms',
  contentGenerationTime: 'avg generation time < 3s',
  
  // Business
  dailyActiveUsers: 'DAU growth rate',
  contentGenerationsPerUser: 'engagement metric',
  subscriptionConversion: 'trial to paid conversion',
  
  // Technical
  errorRate: '< 1% error rate',
  uptime: '99.9% availability',
  aiApiCosts: 'cost per generation tracking'
};
```

## Development Workflow

### Environment Setup
```bash
# Development
NODE_ENV=development
DATABASE_URL=postgresql://localhost:5432/contentcraft_dev
REDIS_URL=redis://localhost:6379
OPENAI_API_KEY=sk-...

# Staging
NODE_ENV=staging
DATABASE_URL=postgresql://staging-db/contentcraft
REDIS_URL=redis://staging-redis:6379

# Production
NODE_ENV=production
DATABASE_URL=postgresql://prod-db/contentcraft
REDIS_URL=redis://prod-redis:6379
```

### CI/CD Pipeline
```yaml
# .github/workflows/deploy.yml
name: Deploy
on:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Run tests
        run: npm test
      - name: Type check
        run: npm run type-check
      - name: Lint
        run: npm run lint

  deploy:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - name: Deploy to production
        run: # Deploy commands
```

## Future Architecture Considerations

### Scaling Strategies
1. **Horizontal Scaling:** Load balancers, multiple server instances
2. **Database Sharding:** User-based sharding for large datasets
3. **Microservices Split:** Separate AI service, billing service
4. **Edge Computing:** Content generation closer to users

### Advanced Features
1. **Custom AI Models:** Fine-tuned models for specific industries
2. **Real-time Collaboration:** WebSocket-based collaborative editing
3. **Advanced Analytics:** Machine learning for content performance prediction
4. **Multi-language Support:** International expansion

---

**Architecture Status:** Designed ✅  
**Next Step:** Begin MVP development  
**Estimated Development Time:** 6-8 weeks for MVP  
**Technical Risk Level:** Low (proven technologies, clear architecture)