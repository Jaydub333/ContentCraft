#!/bin/bash

# ContentCraft AI - DigitalOcean Auto-Setup Script
# This script automatically sets up ContentCraft AI on a fresh DigitalOcean droplet

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="contentcraft-ai"
APP_USER="contentcraft"
APP_DIR="/home/$APP_USER/$APP_NAME"
REPO_URL="https://github.com/your-username/contentcraft-ai.git"  # Update this

# Functions
log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
    exit 1
}

warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    error "Please run this script as root (use sudo)"
fi

log "🚀 Starting ContentCraft AI setup on DigitalOcean..."

# Update system
log "📦 Updating system packages..."
apt update && apt upgrade -y

# Install Docker
log "🐳 Installing Docker..."
if ! command -v docker &> /dev/null; then
    curl -fsSL https://get.docker.com -o get-docker.sh
    sh get-docker.sh
    rm get-docker.sh
    success "Docker installed successfully"
else
    log "Docker already installed"
fi

# Install Docker Compose
log "🔧 Installing Docker Compose..."
if ! command -v docker-compose &> /dev/null; then
    apt install docker-compose-plugin -y
    success "Docker Compose installed successfully"
else
    log "Docker Compose already installed"
fi

# Install additional tools
log "🛠️ Installing additional tools..."
apt install -y git curl wget unzip nginx certbot python3-certbot-nginx ufw fail2ban

# Create application user
log "👤 Creating application user..."
if ! id "$APP_USER" &>/dev/null; then
    adduser --disabled-password --gecos "" $APP_USER
    usermod -aG docker $APP_USER
    success "User $APP_USER created successfully"
else
    log "User $APP_USER already exists"
fi

# Setup firewall
log "🔒 Configuring firewall..."
ufw --force enable
ufw allow ssh
ufw allow 80
ufw allow 443
ufw deny 3000  # Block direct access to app
success "Firewall configured"

# Configure fail2ban
log "🛡️ Configuring fail2ban..."
systemctl enable fail2ban
systemctl start fail2ban

# Clone repository as app user
log "📥 Cloning ContentCraft AI repository..."
sudo -u $APP_USER bash << EOF
cd /home/$APP_USER
if [ ! -d "$APP_NAME" ]; then
    git clone $REPO_URL $APP_NAME
    cd $APP_NAME
else
    cd $APP_NAME
    git pull origin main
fi
EOF

success "Repository cloned successfully"

# Setup environment file
log "⚙️ Setting up environment configuration..."
sudo -u $APP_USER bash << 'EOF'
cd /home/contentcraft/contentcraft-ai
cp .env.production .env
EOF

# Generate secure secrets
log "🔐 Generating secure secrets..."
JWT_SECRET=$(openssl rand -base64 64)
SESSION_SECRET=$(openssl rand -base64 64)
DB_PASSWORD=$(openssl rand -base64 32)
REDIS_PASSWORD=$(openssl rand -base64 32)

# Update environment file with generated secrets
sudo -u $APP_USER bash << EOF
cd $APP_DIR
sed -i "s/your-super-secure-jwt-secret-key-here-change-this/$JWT_SECRET/g" .env
sed -i "s/your-session-secret-here-change-this/$SESSION_SECRET/g" .env
sed -i "s/DB_PASSWORD=.*/DB_PASSWORD=$DB_PASSWORD/g" .env
sed -i "s/REDIS_PASSWORD=.*/REDIS_PASSWORD=$REDIS_PASSWORD/g" .env
EOF

success "Environment configured with secure secrets"

# Create necessary directories
log "📁 Creating application directories..."
sudo -u $APP_USER bash << EOF
cd $APP_DIR
mkdir -p logs backups uploads
EOF

# Setup log rotation
log "📋 Setting up log rotation..."
cat > /etc/logrotate.d/contentcraft-ai << 'EOF'
/home/contentcraft/contentcraft-ai/logs/*.log {
    daily
    missingok
    rotate 14
    compress
    delaycompress
    notifempty
    create 644 contentcraft contentcraft
    postrotate
        docker compose -f /home/contentcraft/contentcraft-ai/docker-compose.prod.yml restart backend
    endscript
}
EOF

# Setup backup script
log "💾 Setting up backup system..."
cat > /home/$APP_USER/backup.sh << 'EOF'
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/home/contentcraft/backups"
APP_DIR="/home/contentcraft/contentcraft-ai"

# Create backup directory if it doesn't exist
mkdir -p $BACKUP_DIR

# Database backup
docker compose -f $APP_DIR/docker-compose.prod.yml exec -T database pg_dump -U contentcraft_prod contentcraft_prod > $BACKUP_DIR/db_backup_$DATE.sql

# Compress backup
gzip $BACKUP_DIR/db_backup_$DATE.sql

# Keep only last 7 days of backups
find $BACKUP_DIR -name "db_backup_*.sql.gz" -mtime +7 -delete

echo "Backup completed: db_backup_$DATE.sql.gz"
EOF

chown $APP_USER:$APP_USER /home/$APP_USER/backup.sh
chmod +x /home/$APP_USER/backup.sh

# Schedule daily backups
sudo -u $APP_USER bash << 'EOF'
(crontab -l 2>/dev/null; echo "0 2 * * * /home/contentcraft/backup.sh") | crontab -
EOF

success "Backup system configured"

# Setup monitoring script
log "📊 Setting up monitoring..."
cat > /home/$APP_USER/monitor.sh << 'EOF'
#!/bin/bash
APP_DIR="/home/contentcraft/contentcraft-ai"

# Check if services are running
if ! docker compose -f $APP_DIR/docker-compose.prod.yml ps | grep -q "Up"; then
    echo "$(date): Services are down, attempting restart..." >> /home/contentcraft/logs/monitor.log
    docker compose -f $APP_DIR/docker-compose.prod.yml up -d
fi

# Check application health
if ! curl -f http://localhost:3000/health > /dev/null 2>&1; then
    echo "$(date): Health check failed, restarting backend..." >> /home/contentcraft/logs/monitor.log
    docker compose -f $APP_DIR/docker-compose.prod.yml restart backend
fi
EOF

chown $APP_USER:$APP_USER /home/$APP_USER/monitor.sh
chmod +x /home/$APP_USER/monitor.sh

# Schedule monitoring every 5 minutes
sudo -u $APP_USER bash << 'EOF'
(crontab -l 2>/dev/null; echo "*/5 * * * * /home/contentcraft/monitor.sh") | crontab -
EOF

success "Monitoring configured"

# Setup Nginx reverse proxy
log "🌐 Configuring Nginx reverse proxy..."
cat > /etc/nginx/sites-available/contentcraft-ai << 'EOF'
server {
    listen 80;
    server_name _;
    
    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;
    add_header Content-Security-Policy "default-src 'self' http: https: data: blob: 'unsafe-inline'" always;
    
    # Rate limiting
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Rate limiting
        limit_req zone=api burst=20 nodelay;
    }
    
    # Health check endpoint
    location /health {
        proxy_pass http://localhost:3000/health;
        access_log off;
    }
    
    # Static file caching
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
        proxy_pass http://localhost:3000;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
EOF

# Enable the site
ln -sf /etc/nginx/sites-available/contentcraft-ai /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default

# Test and reload Nginx
nginx -t && systemctl reload nginx
success "Nginx configured successfully"

# Display setup completion message
echo ""
echo "🎉 ContentCraft AI setup completed successfully!"
echo ""
echo "📋 Next Steps:"
echo "1. Update environment variables in: $APP_DIR/.env"
echo "   - Add your OpenAI API key"
echo "   - Add your Stripe live keys"
echo "   - Update CORS_ORIGIN with your domain"
echo ""
echo "2. Deploy the application:"
echo "   sudo -u $APP_USER bash -c 'cd $APP_DIR && docker compose -f docker-compose.prod.yml up -d'"
echo ""
echo "3. Run database migrations:"
echo "   sudo -u $APP_USER bash -c 'cd $APP_DIR && docker compose -f docker-compose.prod.yml exec backend npm run db:migrate'"
echo ""
echo "4. Seed initial data:"
echo "   sudo -u $APP_USER bash -c 'cd $APP_DIR && docker compose -f docker-compose.prod.yml exec backend npm run db:seed'"
echo ""
echo "5. Setup SSL certificate (if using custom domain):"
echo "   certbot --nginx -d your-domain.com"
echo ""
echo "📊 Monitor your application:"
echo "   - Logs: docker compose -f $APP_DIR/docker-compose.prod.yml logs -f"
echo "   - Status: docker compose -f $APP_DIR/docker-compose.prod.yml ps"
echo "   - Health: curl http://localhost/health"
echo ""
echo "🔒 Security:"
echo "   - Firewall is enabled (SSH, HTTP, HTTPS allowed)"
echo "   - Fail2ban is configured"
echo "   - Daily backups are scheduled"
echo "   - Monitoring is active"
echo ""
echo "💡 Your application will be available at: http://$(curl -s ifconfig.me)"
echo ""
echo "🚀 ContentCraft AI is ready to go live!"