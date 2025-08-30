#!/bin/bash

# Environment Setup Script for OLGulve Project Manager
# This script helps set up the environment for both development and production

set -e

echo "======================================"
echo "OLGulve Environment Setup"
echo "======================================"

# Detect environment
if [ "$1" = "production" ]; then
    ENV_MODE="production"
    echo "Setting up for PRODUCTION environment"
else
    ENV_MODE="development"
    echo "Setting up for DEVELOPMENT environment"
fi

# Function to generate secure random secrets
generate_secret() {
    openssl rand -base64 32
}

# Check if .env files exist
setup_api_env() {
    echo ""
    echo "Setting up API environment..."
    
    if [ ! -f "apps/api/.env" ]; then
        cp apps/api/.env.example apps/api/.env
        echo "✅ Created apps/api/.env from template"
        
        # Generate JWT secret
        JWT_SECRET=$(generate_secret)
        sed -i "s/generate-with-openssl-rand-base64-32/$JWT_SECRET/" apps/api/.env
        echo "✅ Generated JWT_SECRET for API"
        
        if [ "$ENV_MODE" = "production" ]; then
            sed -i "s/NODE_ENV=development/NODE_ENV=production/" apps/api/.env
            echo "⚠️  Remember to update DATABASE_URL with production database!"
            echo "⚠️  Remember to configure Redis and RabbitMQ for production!"
        fi
    else
        echo "⚠️  apps/api/.env already exists - skipping"
        JWT_SECRET=$(grep "^JWT_SECRET=" apps/api/.env | cut -d'=' -f2)
    fi
}

setup_web_env() {
    echo ""
    echo "Setting up Web environment..."
    
    if [ ! -f "apps/web/.env.local" ]; then
        cp apps/web/.env.example apps/web/.env.local
        echo "✅ Created apps/web/.env.local from template"
        
        # Generate NEXTAUTH secret
        NEXTAUTH_SECRET=$(generate_secret)
        sed -i "s/generate-with-openssl-rand-base64-32/$NEXTAUTH_SECRET/" apps/web/.env.local
        echo "✅ Generated NEXTAUTH_SECRET for Web"
        
        # Use same JWT secret as API
        sed -i "s/must-match-api-server-jwt-secret/$JWT_SECRET/" apps/web/.env.local
        echo "✅ Synchronized JWT_SECRET with API"
        
        if [ "$ENV_MODE" = "production" ]; then
            sed -i "s/NODE_ENV=development/NODE_ENV=production/" apps/web/.env.local
            sed -i "s|NEXTAUTH_URL=http://localhost:3004|NEXTAUTH_URL=https://your-domain.com|" apps/web/.env.local
            echo "⚠️  Remember to update NEXTAUTH_URL with your production domain!"
            echo "⚠️  Remember to update API URLs for production!"
        fi
    else
        echo "⚠️  apps/web/.env.local already exists - skipping"
    fi
}

# Run database setup
setup_database() {
    echo ""
    echo "Setting up database..."
    
    cd apps/api
    
    # Run migrations
    echo "Running database migrations..."
    npx prisma migrate deploy
    
    if [ "$ENV_MODE" = "development" ]; then
        echo "Seeding development database..."
        npx prisma db seed
        echo "✅ Database seeded with test users"
    else
        echo "⚠️  Production mode - remember to create admin user manually"
    fi
    
    cd ../..
}

# Install dependencies
install_dependencies() {
    echo ""
    echo "Installing dependencies..."
    npm install
    echo "✅ Dependencies installed"
}

# Main execution
install_dependencies
setup_api_env
setup_web_env
setup_database

echo ""
echo "======================================"
echo "Setup Complete!"
echo "======================================"

if [ "$ENV_MODE" = "development" ]; then
    echo ""
    echo "Development environment is ready!"
    echo "Start the servers with:"
    echo "  npm run dev"
    echo ""
    echo "Test users available:"
    echo "  admin@olgulve.test / password123"
    echo "  manager@olgulve.test / password123"
    echo "  user@olgulve.test / password123"
else
    echo ""
    echo "Production environment is configured!"
    echo ""
    echo "⚠️  IMPORTANT - Complete these steps:"
    echo "1. Update DATABASE_URL in apps/api/.env"
    echo "2. Update NEXTAUTH_URL in apps/web/.env.local"
    echo "3. Update API URLs in apps/web/.env.local"
    echo "4. Create production admin user in database"
    echo "5. Configure Redis and RabbitMQ if using"
    echo ""
    echo "Build for production with:"
    echo "  npm run build"
    echo "  npm run start"
fi

echo ""
echo "Environment variables are stored in:"
echo "  - apps/api/.env"
echo "  - apps/web/.env.local"
echo "======================================"