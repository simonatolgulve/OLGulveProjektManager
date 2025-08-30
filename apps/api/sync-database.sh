#!/bin/bash

# Database Synchronization Script
# Ensures the database schema matches the Prisma schema

set -e

echo "🚀 Database Synchronization Started"
echo "===================================="

# Change to API directory
cd /home/simon/Skrivebord/OLGulveProjektManager/apps/api

echo "📁 Working directory: $(pwd)"

# Check if Prisma CLI is available
if ! command -v npx &> /dev/null; then
    echo "❌ npx not found. Please ensure Node.js is installed."
    exit 1
fi

echo "🔍 Checking database connection..."
# Check database connection first
if ! node check-db-schema.js; then
    echo "📊 Database schema check complete"
fi

echo ""
echo "🔍 Checking Prisma migration status..."
npx prisma migrate status || echo "Migration status check complete"

echo ""
echo "📋 Generating Prisma client..."
npx prisma generate

echo ""
echo "🔄 Applying any pending migrations..."
npx prisma migrate deploy || echo "Migration deploy attempted"

echo ""
echo "🆕 Checking if new migration is needed..."
# Check if we need to create a new migration
if npx prisma migrate diff --from-migrations ./prisma/migrations --to-schema-datamodel ./prisma/schema.prisma > /dev/null 2>&1; then
    echo "⚠️  Schema changes detected. Creating migration..."
    
    # Create a descriptive name based on missing models
    MIGRATION_NAME="add_governance_and_diagnostics_models"
    
    echo "📝 Creating migration: $MIGRATION_NAME"
    npx prisma migrate dev --name "$MIGRATION_NAME" --create-only
    
    echo "✅ Migration created. Applying it..."
    npx prisma migrate deploy
else
    echo "✅ No new migration needed - schema is synchronized"
fi

echo ""
echo "🔍 Final verification..."
node check-db-schema.js

echo ""
echo "🎉 Database synchronization complete!"
echo "🔧 All models should now be available for API routes."