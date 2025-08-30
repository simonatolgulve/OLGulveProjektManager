# Multi-stage Dockerfile for OL Gulve API application
# Stage 1: Dependencies and build
FROM node:20-alpine AS builder

# Install necessary build tools
RUN apk add --no-cache python3 make g++

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./
COPY nx.json ./
COPY tsconfig.base.json ./

# Copy workspace configuration
COPY apps/api/package*.json ./apps/api/
COPY libs/ ./libs/

# Install dependencies
RUN npm ci --include=dev

# Copy source code
COPY apps/api/ ./apps/api/

# Generate Prisma client
WORKDIR /app/apps/api
RUN npx prisma generate

# Build the API application
WORKDIR /app
RUN npx nx build api --configuration=production

# Ensure dist/libs exists even if empty (for COPY command)
RUN mkdir -p /app/dist/libs

# Stage 2: Production image
FROM node:20-alpine AS production

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 nodejs && \
    adduser -S -u 1001 -G nodejs nodejs

# Set working directory
WORKDIR /app

# Copy package files for dependency installation
COPY package*.json ./

# Install production dependencies only
# This ensures all runtime dependencies are available
RUN npm ci --omit=dev

# Copy built application from builder stage
COPY --from=builder /app/dist/apps/api ./dist/apps/api
# Copy libs directory (will be empty if no libs were built)
COPY --from=builder /app/dist/libs ./dist/libs 
COPY --from=builder /app/apps/api/prisma ./prisma

# Copy generated Prisma client from builder
# This overwrites the one from npm ci with the properly generated version
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

# Set environment variables
ENV NODE_ENV=production \
    PORT=3333

# Change ownership to nodejs user
RUN chown -R nodejs:nodejs /app

# Switch to non-root user
USER nodejs

# Expose API port
EXPOSE 3333

# Health check endpoint
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3333/health', (r) => {r.statusCode === 200 ? process.exit(0) : process.exit(1)})"

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start the application
CMD ["node", "dist/apps/api/main.js"]