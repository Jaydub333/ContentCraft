# 🚀 ContentCraft AI - Production Deployment Guide

## Quick Start Options

### Option 1: DigitalOcean One-Click Deploy (Recommended)

**Prerequisites:**
- DigitalOcean account
- Domain name (optional but recommended)
- OpenAI API key
- Stripe account (live keys)

**Steps:**
1. **Create Droplet:**
   ```bash
   # Minimum: 2GB RAM, 1 vCPU, 50GB SSD
   # Recommended: 4GB RAM, 2 vCPU, 80GB SSD
   # OS: Ubuntu 22.04 LTS
   ```

2. **Run Auto-Setup Script:**
   ```bash
   wget https://raw.githubusercontent.com/yourusername/contentcraft-ai/main/scripts/digitalocean-setup.sh
   chmod +x digitalocean-setup.sh
   sudo ./digitalocean-setup.sh
   ```

3. **Configure Environment:**
   ```bash
   cd /opt/contentcraft-ai
   sudo ./scripts/configure-production.sh
   ```

4. **Deploy Application:**
   ```bash
   sudo docker compose -f docker-compose.prod.yml up -d
   ```

### Option 2: Manual Deployment

**Step 1: Server Setup**
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Install additional tools
sudo apt install -y git nginx certbot python3-certbot-nginx ufw fail2ban
```

**Step 2: Clone Repository**
```bash
git clone https://github.com/yourusername/contentcraft-ai.git
cd contentcraft-ai
```

**Step 3: Configure Environment**
```bash
cp .env.production .env
# Edit .env with your production values
nano .env
```

**Step 4: Deploy**
```bash
docker compose -f docker-compose.prod.yml up -d
```

## Environment Configuration

### Required Variables
```bash
# Server
NODE_ENV=production
PORT=3000
CORS_ORIGIN=https://yourdomain.com

# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/contentcraft
REDIS_URL=redis://localhost:6379

# AI Services
OPENAI_API_KEY=sk-...

# Stripe (LIVE keys for production)
STRIPE_SECRET_KEY=sk_live_...
STRIPE_PUBLISHABLE_KEY=pk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Security (generate secure values)
JWT_SECRET=your-secure-jwt-secret
SESSION_SECRET=your-secure-session-secret
```

### Optional Variables
```bash
# Email
EMAIL_SERVICE=sendgrid
EMAIL_API_KEY=your-email-api-key
EMAIL_FROM=noreply@yourdomain.com

# Monitoring
SENTRY_DSN=your-sentry-dsn
```

## Domain & SSL Setup

### With Domain
```bash
# Point your domain A record to server IP
# Configure Nginx
sudo nano /etc/nginx/sites-available/contentcraft

# Enable site
sudo ln -s /etc/nginx/sites-available/contentcraft /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Get SSL certificate
sudo certbot --nginx -d yourdomain.com
```

### Without Domain (IP Access)
```bash
# Update CORS_ORIGIN in .env
CORS_ORIGIN=http://YOUR_SERVER_IP

# Access via: http://YOUR_SERVER_IP
```

## Database Setup

### Option 1: DigitalOcean Managed Database (Recommended)
```bash
# Create PostgreSQL cluster in DO console
# Update DATABASE_URL in .env
DATABASE_URL=postgresql://user:pass@host:port/db?sslmode=require

# Create Redis cluster in DO console
# Update REDIS_URL in .env
REDIS_URL=rediss://user:pass@host:port
```

### Option 2: Self-Hosted (Docker)
```bash
# Uses docker-compose.prod.yml configuration
# Automatic backup to /opt/contentcraft-ai/backups/
```

## Post-Deployment Steps

### 1. Run Database Migrations
```bash
docker compose -f docker-compose.prod.yml exec backend npm run db:migrate
```

### 2. Seed Initial Data
```bash
docker compose -f docker-compose.prod.yml exec backend npm run db:seed
```

### 3. Test Application
```bash
# Health check
curl https://yourdomain.com/health

# API test
curl https://yourdomain.com/api/health
```

### 4. Configure Stripe Webhooks
1. Go to Stripe Dashboard > Webhooks
2. Add endpoint: `https://yourdomain.com/api/webhooks/stripe`
3. Select events: `checkout.session.completed`, `invoice.payment_succeeded`, `customer.subscription.updated`
4. Copy webhook secret to `STRIPE_WEBHOOK_SECRET`

## Monitoring & Maintenance

### View Logs
```bash
# All services
docker compose -f docker-compose.prod.yml logs -f

# Specific service
docker compose -f docker-compose.prod.yml logs -f backend
```

### Check Status
```bash
docker compose -f docker-compose.prod.yml ps
```

### Backup Database
```bash
# Manual backup
docker compose -f docker-compose.prod.yml exec db pg_dump -U contentcraft contentcraft > backup.sql

# Automated backups run daily at 2 AM
```

### Update Application
```bash
git pull origin main
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
```

## Security Checklist

- [ ] Firewall configured (ports 22, 80, 443 only)
- [ ] Fail2ban installed and configured
- [ ] SSL certificate installed
- [ ] Strong passwords and secrets
- [ ] Regular security updates
- [ ] Database backups enabled
- [ ] Monitoring configured

## Troubleshooting

### Common Issues

**Application won't start:**
```bash
# Check logs
docker compose -f docker-compose.prod.yml logs backend

# Check environment variables
docker compose -f docker-compose.prod.yml exec backend env | grep -E "(DATABASE|REDIS|OPENAI|STRIPE)"
```

**Database connection issues:**
```bash
# Test database connection
docker compose -f docker-compose.prod.yml exec backend npm run db:test
```

**SSL certificate issues:**
```bash
# Renew certificate
sudo certbot renew

# Check certificate status
sudo certbot certificates
```

### Performance Optimization

**For high traffic:**
```bash
# Scale backend instances
docker compose -f docker-compose.prod.yml up -d --scale backend=3

# Add load balancer configuration
# Upgrade server resources
# Use CDN for static assets
```

## Cost Estimation (DigitalOcean)

### Minimum Setup
- **Droplet:** $12/month (2GB RAM, 1 vCPU)
- **Domain:** $12/year
- **Total:** ~$13/month

### Recommended Setup
- **Droplet:** $24/month (4GB RAM, 2 vCPU)
- **Managed Database:** $15/month (PostgreSQL)
- **Managed Redis:** $15/month
- **Load Balancer:** $12/month (for scaling)
- **Domain:** $12/year
- **Total:** ~$67/month

### Enterprise Setup
- **Droplet:** $48/month (8GB RAM, 4 vCPU)
- **Managed Database:** $60/month (High-performance)
- **Managed Redis:** $30/month
- **Load Balancer:** $12/month
- **CDN:** $5/month
- **Monitoring:** $10/month
- **Total:** ~$165/month

## Support

- **Documentation:** See `/docs` folder
- **Issues:** GitHub Issues
- **Email:** support@contentcraft.ai
- **Discord:** [Community Server]

---

🎉 **Your ContentCraft AI platform is ready for production!**

Next steps:
1. Configure your environment variables
2. Deploy the application
3. Set up your domain and SSL
4. Configure Stripe webhooks
5. Start generating revenue!