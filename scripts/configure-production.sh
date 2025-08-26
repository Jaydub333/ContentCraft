#!/bin/bash

# ContentCraft AI - Production Configuration Script
# Interactive script to configure production environment variables

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if .env file exists
if [ ! -f ".env" ]; then
    if [ -f ".env.production" ]; then
        cp .env.production .env
        log "Copied .env.production to .env"
    else
        error ".env.production file not found!"
        exit 1
    fi
fi

echo ""
echo "🚀 ContentCraft AI - Production Configuration"
echo "============================================="
echo ""
log "This script will help you configure your production environment."
echo ""

# Function to update environment variable
update_env_var() {
    local var_name=$1
    local var_description=$2
    local current_value=$(grep "^$var_name=" .env | cut -d'=' -f2- | tr -d '"')
    local is_secret=$3
    
    echo ""
    echo "📝 $var_description"
    if [ "$is_secret" = "true" ]; then
        echo "Current: [HIDDEN]"
    else
        echo "Current: $current_value"
    fi
    
    read -p "Enter new value (press Enter to keep current): " new_value
    
    if [ ! -z "$new_value" ]; then
        # Escape special characters for sed
        escaped_value=$(printf '%s\n' "$new_value" | sed 's/[[\/.*^$()+?{|]/\\&/g')
        sed -i "s/^$var_name=.*/$var_name=$escaped_value/" .env
        success "Updated $var_name"
    fi
}

# Function to prompt yes/no
ask_yes_no() {
    local question=$1
    local default=${2:-"n"}
    
    if [ "$default" = "y" ]; then
        prompt="[Y/n]"
    else
        prompt="[y/N]"
    fi
    
    read -p "$question $prompt: " answer
    
    if [ -z "$answer" ]; then
        answer=$default
    fi
    
    case $answer in
        [Yy]* ) return 0;;
        [Nn]* ) return 1;;
        * ) echo "Please answer yes or no."; ask_yes_no "$question" "$default";;
    esac
}

# Get server IP
SERVER_IP=$(curl -s ifconfig.me 2>/dev/null || echo "YOUR_SERVER_IP")

echo "🌐 Server Configuration"
echo "====================="
log "Detected server IP: $SERVER_IP"

if ask_yes_no "Do you have a custom domain?"; then
    read -p "Enter your domain (e.g., contentcraft.com): " DOMAIN
    update_env_var "CORS_ORIGIN" "CORS Origin (your domain)" false
    echo "📋 Don't forget to:"
    echo "   1. Point your domain's A record to: $SERVER_IP"
    echo "   2. Run: sudo certbot --nginx -d $DOMAIN"
else
    sed -i "s/^CORS_ORIGIN=.*/CORS_ORIGIN=http:\/\/$SERVER_IP/" .env
    success "Set CORS_ORIGIN to http://$SERVER_IP"
fi

echo ""
echo "🤖 AI Service Configuration"
echo "============================"
update_env_var "OPENAI_API_KEY" "OpenAI API Key (required for AI features)" true

echo ""
echo "💳 Stripe Payment Configuration"
echo "==============================="
warning "Make sure to use LIVE Stripe keys for production!"
update_env_var "STRIPE_SECRET_KEY" "Stripe Secret Key (sk_live_...)" true
update_env_var "STRIPE_PUBLISHABLE_KEY" "Stripe Publishable Key (pk_live_...)" true
update_env_var "STRIPE_WEBHOOK_SECRET" "Stripe Webhook Secret (whsec_...)" true

echo ""
echo "🔐 Security Configuration"
echo "========================"
log "Generating secure JWT and session secrets..."

# Generate secure secrets if they're still default
if grep -q "your-super-secure-jwt-secret-key-here-change-this" .env; then
    JWT_SECRET=$(openssl rand -base64 64)
    sed -i "s/your-super-secure-jwt-secret-key-here-change-this/$JWT_SECRET/" .env
    success "Generated new JWT secret"
fi

if grep -q "your-session-secret-here-change-this" .env; then
    SESSION_SECRET=$(openssl rand -base64 64)
    sed -i "s/your-session-secret-here-change-this/$SESSION_SECRET/" .env
    success "Generated new session secret"
fi

echo ""
echo "📧 Email Configuration (Optional)"
echo "=================================="
if ask_yes_no "Do you want to configure email notifications?"; then
    update_env_var "EMAIL_SERVICE" "Email Service (sendgrid, mailgun, etc.)" false
    update_env_var "EMAIL_API_KEY" "Email API Key" true
    update_env_var "EMAIL_FROM" "From Email Address" false
else
    log "Skipping email configuration"
fi

echo ""
echo "💾 Database Configuration"
echo "========================"
if ask_yes_no "Are you using DigitalOcean Managed Database?"; then
    echo "📋 To get your database URL:"
    echo "   1. Go to DigitalOcean Console > Databases"
    echo "   2. Select your PostgreSQL cluster"
    echo "   3. Copy the connection string"
    echo "   4. Format: postgresql://username:password@host:port/database?sslmode=require"
    update_env_var "DATABASE_URL" "Database URL" true
else
    log "Using Docker PostgreSQL (default configuration)"
fi

echo ""
echo "🔴 Redis Configuration"
echo "====================="
if ask_yes_no "Are you using DigitalOcean Managed Redis?"; then
    echo "📋 To get your Redis URL:"
    echo "   1. Go to DigitalOcean Console > Databases"
    echo "   2. Select your Redis cluster"
    echo "   3. Copy the connection string"
    echo "   4. Format: rediss://username:password@host:port"
    update_env_var "REDIS_URL" "Redis URL" true
else
    log "Using Docker Redis (default configuration)"
fi

echo ""
echo "✅ Configuration Complete!"
echo "=========================="
success "Environment variables have been configured."

echo ""
echo "🚀 Next Steps:"
echo "1. Deploy the application:"
echo "   docker compose -f docker-compose.prod.yml up -d"
echo ""
echo "2. Run database migrations:"
echo "   docker compose -f docker-compose.prod.yml exec backend npm run db:migrate"
echo ""
echo "3. Seed initial data:"
echo "   docker compose -f docker-compose.prod.yml exec backend npm run db:seed"
echo ""
echo "4. Check application status:"
echo "   docker compose -f docker-compose.prod.yml ps"
echo ""
echo "5. View logs:"
echo "   docker compose -f docker-compose.prod.yml logs -f"
echo ""
echo "6. Test the application:"
if [ ! -z "$DOMAIN" ]; then
    echo "   https://$DOMAIN/health"
else
    echo "   http://$SERVER_IP/health"
fi
echo ""
echo "🎉 Your ContentCraft AI platform is ready to go live!"