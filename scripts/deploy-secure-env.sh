#!/bin/bash

# Deploy Secure Environment Files
# This script deploys the secure environment files and updates services

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "========================================="
echo "Deploying Secure Environment Files"
echo "========================================="

# Check if secure files exist
if [ ! -f ".env.secure" ]; then
    echo -e "${RED}Error: .env.secure not found${NC}"
    echo "Please run secure_env_generator.py first"
    exit 1
fi

echo -e "${YELLOW}WARNING: This will replace all current .env files${NC}"
echo "Current services will need to be restarted with new credentials"
read -p "Continue? (y/N): " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]
then
    echo "Deployment cancelled"
    exit 1
fi

# Stop running services
echo -e "${YELLOW}Stopping current services...${NC}"
docker-compose down 2>/dev/null || true
pm2 stop all 2>/dev/null || true

# Deploy secure environment files
echo -e "${GREEN}Deploying secure environment files...${NC}"
cp .env.secure .env
cp apps/api/.env.secure apps/api/.env
cp apps/web/.env.secure apps/web/.env.local
cp apps/ai-services/.env.secure apps/ai-services/.env

echo -e "${GREEN}✓ Environment files deployed${NC}"

# Update database password if PostgreSQL is running
if docker ps | grep -q postgres; then
    echo -e "${YELLOW}Updating PostgreSQL password...${NC}"
    # Read new password from secure file
    NEW_PASS=$(grep "^POSTGRES_PASSWORD=" .env | cut -d'=' -f2)
    
    # Update PostgreSQL password
    docker exec -it olgulve-postgres psql -U olgulve -c "ALTER USER olgulve WITH PASSWORD '$NEW_PASS';" 2>/dev/null || {
        echo -e "${YELLOW}Warning: Could not update PostgreSQL password. You'll need to do this manually.${NC}"
    }
fi

# Create secure credentials summary
echo -e "${GREEN}Creating credentials summary...${NC}"
cat > .secure-credentials/deployment-summary.txt << EOF
Secure Environment Deployment Summary
=====================================
Date: $(date)

Files Deployed:
- .env
- apps/api/.env  
- apps/web/.env.local
- apps/ai-services/.env

Next Steps:
1. Restart Docker services: docker-compose up -d
2. Restart API: cd apps/api && npm run dev
3. Restart Web: cd apps/web && npm run dev
4. Update any external services with new credentials

Security Checklist:
[ ] Remove old .env.backup files after confirming services work
[ ] Ensure .secure-credentials/ is in .gitignore
[ ] Never commit .env files to git
[ ] Store credentials backup in secure password manager
[ ] Update CI/CD with new credentials
EOF

echo -e "${GREEN}✓ Deployment complete${NC}"
echo ""
echo "Next steps:"
echo "1. Start services with new credentials:"
echo "   docker-compose up -d"
echo "2. Test all services to ensure they work with new passwords"
echo "3. Remove old backup files once confirmed working:"
echo "   rm *.backup.*"
echo ""
echo -e "${RED}IMPORTANT: Update any external services or CI/CD pipelines with new credentials${NC}"