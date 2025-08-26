# 🚀 ContentCraft AI - Quick Deploy Guide

## Prerequisites Checklist

Before deploying, ensure you have:

### ✅ Required API Keys
- [ ] **OpenAI API Key** - Get from https://platform.openai.com/api-keys
- [ ] **Stripe Live Keys** - Get from https://dashboard.stripe.com/apikeys
  - Secret Key (sk_live_...)
  - Publishable Key (pk_live_...)
  - Webhook Secret (whsec_...)

### ✅ Server Setup
- [ ] **DigitalOcean Account** or any Ubuntu 22.04 server
- [ ] **Domain Name** (optional but recommended)
- [ ] **SSH Access** to your server

## 🎯 5-Minute Deployment

### Step 1: Create Server
```bash
# DigitalOcean Droplet Specs:
# - Ubuntu 22.04 LTS
# - 2GB RAM minimum (4GB recommended)
# - 50GB SSD minimum
```

### Step 2: Connect to Server
```bash
ssh root@YOUR_SERVER_IP
```

### Step 3: Download & Run Setup
```bash
# Download the project
git clone https://github.com/yourusername/contentcraft-ai.git
cd contentcraft-ai

# Make scripts executable
chmod +x scripts/*.sh

# Run automated setup (installs Docker, Nginx, etc.)
sudo ./scripts/digitalocean-setup.sh
```

### Step 4: Configure Environment
```bash
# Interactive configuration
sudo ./scripts/configure-production.sh
```

**During configuration, you'll be prompted for:**
- Your domain name (or use server IP)
- OpenAI API key
- Stripe live keys
- Email settings (optional)

### Step 5: Deploy Application
```bash
# Start all services
sudo docker compose -f docker-compose.prod.yml up -d

# Run database setup
sudo docker compose -f docker-compose.prod.yml exec backend npm run db:migrate
sudo docker compose -f docker-compose.prod.yml exec backend npm run db:seed
```

### Step 6: Set Up SSL (If Using Domain)
```bash
# Get free SSL certificate
sudo certbot --nginx -d yourdomain.com
```

## ✅ Verify Deployment

### Check Application Health
```bash
# Test health endpoint
curl https://yourdomain.com/health
# Should return: {"status":"ok"}

# Test API
curl https://yourdomain.com/api/health
# Should return: {"status":"healthy","database":"connected"}
```

### Check Services
```bash
# View running containers
sudo docker compose -f docker-compose.prod.yml ps

# View logs
sudo docker compose -f docker-compose.prod.yml logs -f
```

## 🎉 Go Live!

Once health checks pass:

1. **Visit your site:** https://yourdomain.com
2. **Create admin account**
3. **Test content generation**
4. **Test payment flow**
5. **Configure Stripe webhooks**

## 💳 Stripe Webhook Setup

1. Go to Stripe Dashboard > Webhooks
2. Add endpoint: `https://yourdomain.com/api/webhooks/stripe`
3. Select events:
   - `checkout.session.completed`
   - `invoice.payment_succeeded`
   - `customer.subscription.updated`
4. Copy webhook secret to your environment

## 🔧 Troubleshooting

### Application Won't Start
```bash
# Check logs
sudo docker compose -f docker-compose.prod.yml logs backend

# Check environment
sudo docker compose -f docker-compose.prod.yml exec backend env | grep -E "(OPENAI|STRIPE|DATABASE)"
```

### Database Issues
```bash
# Reset database
sudo docker compose -f docker-compose.prod.yml down
sudo docker volume rm contentcraft-ai_postgres_data
sudo docker compose -f docker-compose.prod.yml up -d
```

### SSL Issues
```bash
# Check certificate
sudo certbot certificates

# Renew if needed
sudo certbot renew
```

## 📊 Monitoring

### View Performance
```bash
# System resources
htop

# Docker stats
sudo docker stats

# Application logs
sudo tail -f /opt/contentcraft-ai/logs/production.log
```

### Backup Database
```bash
# Manual backup
sudo docker compose -f docker-compose.prod.yml exec db pg_dump -U contentcraft contentcraft > backup-$(date +%Y%m%d).sql
```

## 🚀 Success!

Your ContentCraft AI platform is now live and ready to:
- Generate AI-powered content
- Process payments via Stripe
- Scale with your business growth

**Next Steps:**
1. Share your platform with users
2. Monitor performance and usage
3. Gather feedback for improvements
4. Scale resources as needed

---

**Need Help?**
- Check the full deployment guide: `DEPLOYMENT_GUIDE.md`
- Review the production checklist: `PRODUCTION_CHECKLIST.md`
- Contact support: support@contentcraft.ai