# ContentCraft AI - Production Deployment Guide

This guide provides comprehensive instructions for deploying ContentCraft AI to production.

## 📋 Prerequisites

### System Requirements
- **OS**: Linux (Ubuntu 20.04+ recommended) or Windows Server
- **RAM**: Minimum 4GB, Recommended 8GB+
- **CPU**: Minimum 2 cores, Recommended 4+ cores
- **Storage**: Minimum 20GB SSD
- **Network**: Public IP address and domain name

### Required Software
- Docker 20.10+
- Docker Compose 2.0+
- Git
- SSL Certificate (Let's Encrypt recommended)

### Required Services
- **Database**: PostgreSQL 15+ (managed service recommended)
- **Cache**: Redis 7+ (managed service recommended)
- **Email**: SendGrid, AWS SES, or similar
- **Monitoring**: Optional but recommended

## 🔧 Environment Setup

### 1. Clone Repository
```bash
git clone https://github.com/your-username/contentcraft-ai.git
cd contentcraft-ai
```

### 2. Environment Configuration

Copy the production environment template:
```bash
cp .env.production .env
```

Update `.env` with your production values:

```bash
# Server Configuration
NODE_ENV=production
PORT=3000
HOST=0.0.0.0

# Database (Use managed PostgreSQL service)
DATABASE_URL=postgresql://username:password@your-db-host:5432/contentcraft_prod

# Redis (Use managed Redis service)
REDIS_URL=redis://username:password@your-redis-host:6379

# Security (Generate strong secrets)
JWT_SECRET=your-super-secure-jwt-secret-256-bits-minimum
JWT_EXPIRES_IN=7d
JWT_REFRESH_EXPIRES_IN=30d
BCRYPT_ROUNDS=12
SESSION_SECRET=your-session-secret-256-bits-minimum

# CORS
CORS_ORIGIN=https://your-domain.com
CORS_CREDENTIALS=true

# AI Services
OPENAI_API_KEY=sk-your-openai-api-key
OPENAI_MODEL=gpt-4
OPENAI_MAX_TOKENS=2000

# Stripe (Production keys)
STRIPE_SECRET_KEY=sk_live_your_stripe_secret_key
STRIPE_PUBLISHABLE_KEY=pk_live_your_stripe_publishable_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret

# Email (Optional)
EMAIL_SERVICE=sendgrid
EMAIL_API_KEY=your-email-api-key
EMAIL_FROM=noreply@your-domain.com

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# Logging
LOG_LEVEL=info
LOG_FILE=logs/production.log

# Monitoring
HEALTH_CHECK_INTERVAL=30000
METRICS_ENABLED=true
```

## 🚀 Deployment Options

### Option 1: Docker Compose (Recommended for small to medium deployments)

#### Quick Deployment
```bash
# Make deployment script executable
chmod +x scripts/deploy.sh

# Run deployment
./scripts/deploy.sh
```

#### Manual Deployment
```bash
# Build and start services
docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# Run database migrations
docker-compose exec backend npx prisma migrate deploy

# Check service status
docker-compose ps
```

### Option 2: Cloud Deployment

#### AWS ECS/Fargate
1. Push images to ECR
2. Create ECS task definitions
3. Set up Application Load Balancer
4. Configure RDS PostgreSQL and ElastiCache Redis
5. Deploy using ECS service

#### Google Cloud Run
1. Push images to Google Container Registry
2. Deploy backend to Cloud Run
3. Deploy frontend to Cloud Run or Firebase Hosting
4. Configure Cloud SQL PostgreSQL and Memorystore Redis

#### Azure Container Instances
1. Push images to Azure Container Registry
2. Create container groups
3. Set up Application Gateway
4. Configure Azure Database for PostgreSQL and Azure Cache for Redis

### Option 3: Kubernetes

See `k8s/` directory for Kubernetes manifests (to be created).

## 🔒 Security Configuration

### SSL/TLS Setup

#### Using Let's Encrypt with Certbot
```bash
# Install Certbot
sudo apt-get update
sudo apt-get install certbot python3-certbot-nginx

# Obtain certificate
sudo certbot --nginx -d your-domain.com -d www.your-domain.com

# Auto-renewal
sudo crontab -e
# Add: 0 12 * * * /usr/bin/certbot renew --quiet
```

### Firewall Configuration
```bash
# Allow HTTP and HTTPS
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# Allow SSH (if needed)
sudo ufw allow 22/tcp

# Enable firewall
sudo ufw enable
```

### Security Headers
The nginx configuration includes security headers:
- X-Frame-Options
- X-XSS-Protection
- X-Content-Type-Options
- Referrer-Policy
- Content-Security-Policy

## 📊 Monitoring and Logging

### Health Checks
- Backend: `http://your-domain.com/api/health`
- Frontend: `http://your-domain.com/health`

### Log Management
```bash
# View application logs
docker-compose logs -f backend
docker-compose logs -f frontend

# View specific service logs
docker-compose logs -f database
docker-compose logs -f redis
```

### Monitoring Setup (Optional)

#### Prometheus + Grafana
```bash
# Add monitoring stack
docker-compose -f docker-compose.yml -f docker-compose.monitoring.yml up -d
```

#### Application Performance Monitoring
- **Sentry**: Error tracking and performance monitoring
- **New Relic**: Full-stack observability
- **DataDog**: Infrastructure and application monitoring

## 🔄 Maintenance

### Backup Strategy

#### Automated Backups
```bash
# Create backup
./scripts/deploy.sh backup

# Schedule daily backups
crontab -e
# Add: 0 2 * * * /path/to/contentcraft-ai/scripts/deploy.sh backup
```

#### Manual Database Backup
```bash
# Export database
docker-compose exec database pg_dump -U contentcraft contentcraft > backup.sql

# Import database
docker-compose exec -T database psql -U contentcraft contentcraft < backup.sql
```

### Updates and Rollbacks

#### Update Application
```bash
# Pull latest changes
git pull origin main

# Deploy updates
./scripts/deploy.sh
```

#### Rollback
```bash
# Rollback to previous version
git checkout previous-commit-hash
./scripts/deploy.sh
```

### Performance Optimization

#### Database Optimization
- Regular VACUUM and ANALYZE
- Index optimization
- Connection pooling
- Read replicas for scaling

#### Caching Strategy
- Redis for session storage
- Application-level caching
- CDN for static assets

#### Scaling
- Horizontal scaling with load balancer
- Database read replicas
- Redis clustering
- Container orchestration (Kubernetes)

## 🚨 Troubleshooting

### Common Issues

#### Service Won't Start
```bash
# Check logs
docker-compose logs service-name

# Check service status
docker-compose ps

# Restart service
docker-compose restart service-name
```

#### Database Connection Issues
```bash
# Test database connection
docker-compose exec backend npx prisma db pull

# Check database logs
docker-compose logs database
```

#### High Memory Usage
```bash
# Check container resource usage
docker stats

# Adjust memory limits in docker-compose.prod.yml
```

### Performance Issues
- Monitor response times
- Check database query performance
- Analyze Redis cache hit rates
- Review application logs for errors

## 📞 Support

### Getting Help
- Check application logs first
- Review this documentation
- Check GitHub issues
- Contact support team

### Emergency Contacts
- DevOps Team: devops@your-company.com
- On-call Engineer: +1-xxx-xxx-xxxx

## 📝 Changelog

### Version 1.0.0
- Initial production deployment
- Docker containerization
- CI/CD pipeline
- Security hardening
- Monitoring setup

---

**Last Updated**: $(date +'%Y-%m-%d')
**Version**: 1.0.0