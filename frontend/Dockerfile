# Multi-stage build for ContentCraft AI Frontend
FROM node:18-alpine AS base

# Install dependencies only when needed
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production image with nginx
FROM nginx:alpine AS runner

# Copy built application to nginx
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Create non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S contentcraft -u 1001

# Set permissions
RUN chown -R contentcraft:nodejs /usr/share/nginx/html
RUN chown -R contentcraft:nodejs /var/cache/nginx
RUN chown -R contentcraft:nodejs /var/log/nginx
RUN chown -R contentcraft:nodejs /etc/nginx/conf.d
RUN touch /var/run/nginx.pid
RUN chown -R contentcraft:nodejs /var/run/nginx.pid

# Switch to non-root user
USER contentcraft

# Expose port
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost/ || exit 1

# Start nginx
CMD ["nginx", "-g", "daemon off;"]