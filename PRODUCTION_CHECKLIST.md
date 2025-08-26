# ✅ ContentCraft AI - Production Deployment Checklist

## Pre-Deployment Requirements

### 🔑 API Keys & Credentials
- [ ] **OpenAI API Key** (required)
  - Get from: https://platform.openai.com/api-keys
  - Format: `sk-...`
  - Billing setup required

- [ ] **Stripe Live Keys** (required for payments)
  - [ ] Secret Key: `sk_live_...`
  - [ ] Publishable Key: `pk_live_...`
  - [ ] Webhook Secret: `whsec_...`
  - Get from: https://dashboard.stripe.com/apikeys

### 🌐 Server & Domain
- [ ] **DigitalOcean Account** (or alternative hosting)
- [ ] **Server/Droplet Created**
  - Minimum: 2GB RAM, 1 vCPU, 50GB SSD
  - Recommended: 4GB RAM, 2 vCPU, 80GB SSD
  - OS: Ubuntu 22.04 LTS

- [ ] **Domain Name** (optional but recommended)
  - DNS A record pointing to server IP
  - Propagation completed (24-48 hours)

### 📧 Email Service (Optional)
- [ ] **Email Provider Setup**
  - SendGrid, Mailgun, or similar
  - API key obtained
  - From address configured

## Deployment Steps

### 1. Server Preparation
- [ ] **SSH Access Configured**
  ```bash
  ssh root@YOUR_SERVER_IP
  ```

- [ ] **Auto-Setup Script Downloaded**
  ```bash
  wget https://raw.githubusercontent.com/yourusername/contentcraft-ai/main/scripts/digitalocean-setup.sh
  chmod +x digitalocean-setup.sh
  ```

- [ ] **System Setup Completed**
  ```bash
  sudo ./digitalocean-setup.sh
  ```

### 2. Application Configuration
- [ ] **Repository Cloned**
  ```bash
  cd /opt/contentcraft-ai
  ```

- [ ] **Environment Variables Configured**
  ```bash
  sudo ./scripts/configure-production.sh
  ```

- [ ] **Environment File Validated**
  - [ ] `NODE_ENV=production`
  - [ ] `DATABASE_URL` set
  - [ ] `REDIS_URL` set
  - [ ] `OPENAI_API_KEY` set
  - [ ] `STRIPE_SECRET_KEY` set (live key)
  - [ ] `STRIPE_PUBLISHABLE_KEY` set (live key)
  - [ ] `STRIPE_WEBHOOK_SECRET` set
  - [ ] `JWT_SECRET` generated (secure)
  - [ ] `SESSION_SECRET` generated (secure)
  - [ ] `CORS_ORIGIN` set to domain or IP

### 3. Application Deployment
- [ ] **Docker Containers Started**
  ```bash
  sudo docker compose -f docker-compose.prod.yml up -d
  ```

- [ ] **Database Migrations Run**
  ```bash
  sudo docker compose -f docker-compose.prod.yml exec backend npm run db:migrate
  ```

- [ ] **Initial Data Seeded**
  ```bash
  sudo docker compose -f docker-compose.prod.yml exec backend npm run db:seed
  ```

### 4. SSL & Domain Setup (If Using Domain)
- [ ] **Nginx Configured**
  - Configuration file created
  - Site enabled
  - Nginx reloaded

- [ ] **SSL Certificate Obtained**
  ```bash
  sudo certbot --nginx -d yourdomain.com
  ```

- [ ] **HTTPS Redirect Working**
  - HTTP automatically redirects to HTTPS
  - Certificate valid and trusted

## Post-Deployment Verification

### 🔍 Health Checks
- [ ] **Application Health**
  ```bash
  curl https://yourdomain.com/health
  # Expected: {"status":"ok","timestamp":"..."}
  ```

- [ ] **API Health**
  ```bash
  curl https://yourdomain.com/api/health
  # Expected: {"status":"healthy","database":"connected","redis":"connected"}
  ```

- [ ] **Database Connection**
  ```bash
  sudo docker compose -f docker-compose.prod.yml exec backend npm run db:test
  # Expected: Database connection successful
  ```

### 🧪 Functionality Tests
- [ ] **Frontend Loading**
  - Visit https://yourdomain.com
  - Page loads without errors
  - No console errors in browser

- [ ] **User Registration**
  - Create test account
  - Email verification works (if configured)
  - Login successful

- [ ] **AI Content Generation**
  - Test content generation features
  - OpenAI API calls working
  - Content quality acceptable

- [ ] **Payment Processing**
  - Test subscription signup
  - Stripe checkout working
  - Webhook events received
  - User upgraded to paid plan

### 🔒 Security Verification
- [ ] **Firewall Active**
  ```bash
  sudo ufw status
  # Expected: Active with ports 22, 80, 443 allowed
  ```

- [ ] **Fail2ban Running**
  ```bash
  sudo systemctl status fail2ban
  # Expected: Active (running)
  ```

- [ ] **SSL Grade A+**
  - Test at: https://www.ssllabs.com/ssltest/
  - Grade A or A+ required

- [ ] **Security Headers**
  - HSTS enabled
  - X-Frame-Options set
  - X-Content-Type-Options set

## Stripe Configuration

### 📊 Webhook Setup
- [ ] **Webhook Endpoint Added**
  - URL: `https://yourdomain.com/api/webhooks/stripe`
  - Events: `checkout.session.completed`, `invoice.payment_succeeded`, `customer.subscription.updated`
  - Secret copied to environment

- [ ] **Test Webhook**
  ```bash
  # Check webhook logs
  sudo docker compose -f docker-compose.prod.yml logs backend | grep webhook
  ```

### 💰 Product & Pricing Setup
- [ ] **Products Created in Stripe**
  - Starter Plan: $29/month
  - Professional Plan: $79/month
  - Enterprise Plan: $199/month

- [ ] **Price IDs Updated**
  - Update in application configuration
  - Test checkout flows

## Monitoring & Maintenance

### 📈 Monitoring Setup
- [ ] **Log Rotation Configured**
  ```bash
  sudo logrotate -d /etc/logrotate.d/contentcraft
  ```

- [ ] **Backup System Active**
  ```bash
  sudo crontab -l | grep backup
  # Expected: Daily backup cron job
  ```

- [ ] **Health Monitoring**
  - Uptime monitoring service configured
  - Alert notifications setup

### 🔄 Maintenance Tasks
- [ ] **Auto-Updates Configured**
  ```bash
  sudo systemctl status unattended-upgrades
  # Expected: Active (running)
  ```

- [ ] **SSL Auto-Renewal**
  ```bash
  sudo systemctl status certbot.timer
  # Expected: Active (waiting)
  ```

## Performance Optimization

### ⚡ Speed Tests
- [ ] **Page Load Speed**
  - Test at: https://pagespeed.web.dev/
  - Score 90+ for mobile and desktop

- [ ] **API Response Times**
  - Health endpoint < 100ms
  - Content generation < 5s
  - User operations < 500ms

### 📊 Resource Usage
- [ ] **Server Resources**
  ```bash
  htop
  # Check CPU and memory usage
  ```

- [ ] **Database Performance**
  ```bash
  sudo docker compose -f docker-compose.prod.yml exec db psql -U contentcraft -c "SELECT * FROM pg_stat_activity;"
  ```

## Go-Live Checklist

### 🚀 Final Steps
- [ ] **All Tests Passing**
  - Health checks ✅
  - Functionality tests ✅
  - Security verification ✅
  - Performance acceptable ✅

- [ ] **Documentation Updated**
  - README.md updated with live URLs
  - API documentation current
  - User guides available

- [ ] **Team Notified**
  - Development team informed
  - Support team briefed
  - Marketing team ready

- [ ] **Monitoring Active**
  - Error tracking enabled
  - Performance monitoring active
  - Uptime monitoring configured

### 📢 Launch Activities
- [ ] **DNS Propagation Complete**
  - Test from multiple locations
  - All regions accessible

- [ ] **Social Media Ready**
  - Launch posts prepared
  - Screenshots updated
  - Demo videos ready

- [ ] **Customer Support Ready**
  - Support documentation updated
  - Team trained on new features
  - Escalation procedures defined

## Emergency Contacts

- **Technical Lead:** [Your Email]
- **DevOps:** [DevOps Email]
- **DigitalOcean Support:** https://cloud.digitalocean.com/support
- **Stripe Support:** https://support.stripe.com/
- **OpenAI Support:** https://help.openai.com/

## Rollback Plan

If issues occur:

1. **Stop Application**
   ```bash
   sudo docker compose -f docker-compose.prod.yml down
   ```

2. **Restore Previous Version**
   ```bash
   git checkout previous-stable-tag
   sudo docker compose -f docker-compose.prod.yml up -d
   ```

3. **Restore Database** (if needed)
   ```bash
   # Restore from latest backup
   sudo docker compose -f docker-compose.prod.yml exec db psql -U contentcraft contentcraft < /opt/contentcraft-ai/backups/latest.sql
   ```

---

## ✅ Deployment Complete!

**Congratulations!** Your ContentCraft AI platform is now live and ready to serve customers.

**Next Steps:**
1. Monitor application performance
2. Gather user feedback
3. Plan feature updates
4. Scale as needed

**Success Metrics to Track:**
- User registrations
- Subscription conversions
- Content generation volume
- Customer satisfaction
- Revenue growth

🎉 **Welcome to production!**