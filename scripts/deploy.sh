#!/bin/bash

# ContentCraft AI Production Deployment Script
# This script handles the deployment of ContentCraft AI to production

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="contentcraft-ai"
DOCKER_COMPOSE_FILE="docker-compose.yml"
DOCKER_COMPOSE_PROD_FILE="docker-compose.prod.yml"
BACKUP_DIR="./backups"
LOG_FILE="./logs/deploy.log"

# Functions
log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1" | tee -a "$LOG_FILE"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1" | tee -a "$LOG_FILE"
    exit 1
}

warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1" | tee -a "$LOG_FILE"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1" | tee -a "$LOG_FILE"
}

# Check prerequisites
check_prerequisites() {
    log "Checking prerequisites..."
    
    if ! command -v docker &> /dev/null; then
        error "Docker is not installed or not in PATH"
    fi
    
    if ! command -v docker-compose &> /dev/null; then
        error "Docker Compose is not installed or not in PATH"
    fi
    
    if [ ! -f ".env.production" ]; then
        error ".env.production file not found. Please create it with production environment variables."
    fi
    
    success "Prerequisites check passed"
}

# Create backup
create_backup() {
    log "Creating backup..."
    
    mkdir -p "$BACKUP_DIR"
    BACKUP_NAME="backup-$(date +'%Y%m%d-%H%M%S')"
    
    # Backup database
    if docker-compose ps | grep -q "contentcraft-db"; then
        log "Backing up database..."
        docker-compose exec -T database pg_dump -U contentcraft contentcraft > "$BACKUP_DIR/$BACKUP_NAME-db.sql"
    fi
    
    # Backup volumes
    log "Backing up volumes..."
    docker run --rm -v contentcraft_postgres_data:/data -v "$(pwd)/$BACKUP_DIR:/backup" alpine tar czf "/backup/$BACKUP_NAME-postgres.tar.gz" -C /data .
    docker run --rm -v contentcraft_redis_data:/data -v "$(pwd)/$BACKUP_DIR:/backup" alpine tar czf "/backup/$BACKUP_NAME-redis.tar.gz" -C /data .
    
    success "Backup created: $BACKUP_NAME"
}

# Deploy application
deploy() {
    log "Starting deployment..."
    
    # Pull latest images
    log "Pulling latest Docker images..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" -f "$DOCKER_COMPOSE_PROD_FILE" pull
    
    # Stop existing services
    log "Stopping existing services..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" -f "$DOCKER_COMPOSE_PROD_FILE" down
    
    # Start services
    log "Starting services..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" -f "$DOCKER_COMPOSE_PROD_FILE" up -d
    
    # Wait for services to be healthy
    log "Waiting for services to be healthy..."
    sleep 30
    
    # Check service health
    if ! docker-compose -f "$DOCKER_COMPOSE_FILE" -f "$DOCKER_COMPOSE_PROD_FILE" ps | grep -q "Up (healthy)"; then
        warning "Some services may not be healthy. Check logs with: docker-compose logs"
    fi
    
    success "Deployment completed successfully"
}

# Run database migrations
run_migrations() {
    log "Running database migrations..."
    
    # Wait for database to be ready
    sleep 10
    
    # Run Prisma migrations
    docker-compose -f "$DOCKER_COMPOSE_FILE" -f "$DOCKER_COMPOSE_PROD_FILE" exec backend npx prisma migrate deploy
    
    success "Database migrations completed"
}

# Health check
health_check() {
    log "Performing health check..."
    
    # Check backend health
    if curl -f http://localhost:3000/health > /dev/null 2>&1; then
        success "Backend is healthy"
    else
        error "Backend health check failed"
    fi
    
    # Check frontend health
    if curl -f http://localhost/health > /dev/null 2>&1; then
        success "Frontend is healthy"
    else
        error "Frontend health check failed"
    fi
    
    success "All health checks passed"
}

# Cleanup old images
cleanup() {
    log "Cleaning up old Docker images..."
    docker image prune -f
    docker volume prune -f
    success "Cleanup completed"
}

# Main deployment process
main() {
    log "Starting ContentCraft AI deployment process..."
    
    # Create logs directory
    mkdir -p logs
    
    check_prerequisites
    create_backup
    deploy
    run_migrations
    health_check
    cleanup
    
    success "🚀 ContentCraft AI deployment completed successfully!"
    log "Application is now running at:"
    log "  - Frontend: http://localhost"
    log "  - Backend API: http://localhost:3000"
    log "  - Health Check: http://localhost:3000/health"
}

# Handle script arguments
case "${1:-deploy}" in
    "deploy")
        main
        ;;
    "backup")
        check_prerequisites
        create_backup
        ;;
    "health")
        health_check
        ;;
    "cleanup")
        cleanup
        ;;
    "help")
        echo "Usage: $0 [deploy|backup|health|cleanup|help]"
        echo "  deploy  - Full deployment process (default)"
        echo "  backup  - Create backup only"
        echo "  health  - Run health checks only"
        echo "  cleanup - Cleanup old Docker images only"
        echo "  help    - Show this help message"
        ;;
    *)
        error "Unknown command: $1. Use 'help' for usage information."
        ;;
esac