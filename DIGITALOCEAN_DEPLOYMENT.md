# 🌊 DigitalOcean Deployment Guide for ContentCraft AI

## 🚀 Quick Deploy to DigitalOcean

This guide will get ContentCraft AI live on DigitalOcean in under 30 minutes.

## 📋 Prerequisites

### 1. DigitalOcean Account Setup
- [ ] DigitalOcean account with billing enabled
- [ ] SSH key added to your DigitalOcean account
- [ ] Domain name (optional but recommended)

### 2. Required Information
- [ ] OpenAI API Key
- [ ] Stripe Live Keys (publishable & secret)
- [ ] Domain name (if using custom domain)

## 🖥️ Server Specifications

### Recommended Droplet Configuration:
- **Size**: Basic Droplet - $24/month (4GB RAM, 2 vCPUs, 80GB SSD)
- **OS**: Ubuntu 22.04 LTS
- **Region**: Choose closest to your target audience
- **Additional**: Enable monitoring, backups recommended

### Database Options:
1. **Managed Database** (Recommended): $15/month PostgreSQL cluster
2. **Self-hosted**: Include PostgreSQL in Docker setup (saves cost)

## 🚀 One-Click Deployment Script

### Step 1: Create Droplet
```bash
# Create a new droplet via DigitalOcean CLI (optional)
doctl compute droplet create contentcraft-ai \
  --size s-2vcpu-4gb \
  --image ubuntu-22-04-x64 \
  --region nyc1 \
  --ssh-keys YOUR_SSH_KEY_ID
```

### Step 2: Connect to Your Droplet
```bash
ssh root@YOUR_DROPLET_IP
```

### Step 3: Run Auto-Setup Script
```bash
# Download and run the setup script
curl -fsSL https://raw.githubusercontent.com/your-repo/contentcraft-ai/main/scripts/digitalocean-setup.sh | bash
```

## 🔧 Manual Setup (Alternative)

### 1. Initial Server Setup
```bash
# Update system
apt update && apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sh get-docker.sh

# Install Docker Compose
apt install docker-compose-plugin -y

# Install Git
apt install git -y

# Create app user
adduser --disabled-password --gecos "" contentcraft
usermod -aG docker contentcraft
```

### 2. Clone and Setup Application
```bash
# Switch to app user
su - contentcraft

# Clone repository
git clone https://github.com/your-repo/contentcraft-ai.git
cd contentcraft-ai

# Copy production environment
cp .env.production .env
```

### 3. Configure Environment Variables
```bash
# Edit production environment
nano .env
```

**Required Variables:**
```env
# Server
NODE_ENV=production
PORT=3000
HOST=0.0.0.0

# Database (if using managed database)
DATABASE_URL=postgresql://username:password@your-db-host:25060/contentcraft?sslmode=require

# Redis (if using managed Redis)
REDIS_URL=rediss://username:password@your-redis-host:25061

# Security
JWT_SECRET=your-super-secure-jwt-secret-here
SESSION_SECRET=your-session-secret-here

# API Keys
OPENAI_API_KEY=sk-your-openai-key-here

# Stripe (LIVE KEYS)
STRIPE_SECRET_KEY=sk_live_your_stripe_secret_key
STRIPE_PUBLISHABLE_KEY=pk_live_your_stripe_publishable_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret

# Domain
CORS_ORIGIN=https://your-domain.com
```

### 4. Deploy with Docker
```bash
# Build and start services
docker compose -f docker-compose.prod.yml up -d

# Run database migrations
docker compose -f docker-compose.prod.yml exec backend npm run db:migrate

# Seed initial data
docker compose -f docker-compose.prod.yml exec backend npm run db:seed
```

## 🌐 Domain & SSL Setup

### Option 1: Using DigitalOcean Load Balancer (Recommended)
1. Create a Load Balancer in DigitalOcean console
2. Add SSL certificate (Let's Encrypt or upload custom)
3. Forward traffic to your droplet on port 80

### Option 2: Direct SSL with Certbot
```bash
# Install Certbot
apt install certbot python3-certbot-nginx -y

# Get SSL certificate
certbot --nginx -d your-domain.com

# Auto-renewal
echo "0 12 * * * /usr/bin/certbot renew --quiet" | crontab -
```

## 📊 Monitoring Setup

### DigitalOcean Monitoring
- Enable monitoring in droplet settings
- Set up alerts for CPU, memory, and disk usage
- Configure uptime monitoring

### Application Monitoring
```bash
# View logs
docker compose -f docker-compose.prod.yml logs -f

# Monitor resource usage
docker stats

# Health check
curl http://localhost:3000/health
```

## 🔒 Security Hardening

### Firewall Setup
```bash
# Enable UFW
ufw enable

# Allow SSH, HTTP, HTTPS
ufw allow ssh
ufw allow 80
ufw allow 443

# Block direct access to app port
ufw deny 3000
```

### Additional Security
```bash
# Disable root login
sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh

# Install fail2ban
apt install fail2ban -y
```

## 💾 Backup Strategy

### Database Backups
```bash
# Create backup script
cat > /home/contentcraft/backup.sh << 'EOF'
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
docker compose -f /home/contentcraft/contentcraft-ai/docker-compose.prod.yml exec -T database pg_dump -U contentcraft_prod contentcraft_prod > /home/contentcraft/backups/db_backup_$DATE.sql
# Keep only last 7 days
find /home/contentcraft/backups -name "db_backup_*.sql" -mtime +7 -delete
EOF

chmod +x /home/contentcraft/backup.sh

# Schedule daily backups
echo "0 2 * * * /home/contentcraft/backup.sh" | crontab -u contentcraft -
```

### Volume Backups
- Use DigitalOcean Volume Snapshots
- Schedule automatic snapshots in console

## 🚀 Go Live Checklist

- [ ] Droplet created and configured
- [ ] Domain DNS pointing to droplet IP
- [ ] SSL certificate installed
- [ ] Environment variables configured
- [ ] Database migrations completed
- [ ] Application deployed and running
- [ ] Health checks passing
- [ ] Stripe webhooks configured
- [ ] Monitoring and alerts set up
- [ ] Backups configured
- [ ] Security hardening completed

## 🔧 Troubleshooting

### Common Issues

**Application won't start:**
```bash
# Check logs
docker compose -f docker-compose.prod.yml logs backend

# Check environment variables
docker compose -f docker-compose.prod.yml exec backend env | grep -E "DATABASE_URL|REDIS_URL|OPENAI_API_KEY"
```

**Database connection issues:**
```bash
# Test database connection
docker compose -f docker-compose.prod.yml exec backend npm run db:test
```

**SSL certificate issues:**
```bash
# Check certificate status
certbot certificates

# Renew certificate
certbot renew --dry-run
```

## 📞 Support

- DigitalOcean Documentation: https://docs.digitalocean.com/
- Community Support: https://www.digitalocean.com/community/
- Application Logs: `/home/contentcraft/contentcraft-ai/logs/`

## 💰 Cost Estimation

**Monthly Costs:**
- Droplet (4GB): $24/month
- Managed PostgreSQL: $15/month (optional)
- Managed Redis: $15/month (optional)
- Load Balancer: $12/month (optional)
- Backups: $1.20/month (20GB)

**Total: $27-67/month** depending on configuration

---

🎉 **Your ContentCraft AI platform will be live and ready for customers!**