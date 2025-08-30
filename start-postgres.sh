#!/bin/bash

# PostgreSQL Startup Script for OLGulve Project Manager

echo "==================================="
echo "PostgreSQL Startup Helper"
echo "==================================="

# Function to check if port is in use
check_port() {
    nc -z localhost $1 2>/dev/null
    return $?
}

# Option 1: Try Docker
echo ""
echo "Attempting to start PostgreSQL with Docker..."
echo "-----------------------------------"

# Check if Docker daemon is running
if docker info >/dev/null 2>&1; then
    echo "✓ Docker daemon is running"
    
    # Navigate to project directory
    cd /home/simon/Skrivebord/OLGulveProjektManager
    
    # Start PostgreSQL and PgBouncer
    echo "Starting PostgreSQL containers..."
    docker-compose up -d postgres pgbouncer
    
    # Wait for PostgreSQL to be ready
    echo "Waiting for PostgreSQL to be ready..."
    for i in {1..30}; do
        if check_port 5432; then
            echo "✓ PostgreSQL is running on port 5432!"
            echo ""
            echo "You can now run Prisma migrations:"
            echo "  cd apps/api"
            echo "  npx prisma migrate dev"
            exit 0
        fi
        echo -n "."
        sleep 1
    done
    
    echo ""
    echo "⚠ PostgreSQL didn't start within 30 seconds"
    docker-compose logs postgres | tail -20
else
    echo "✗ Docker daemon is not running"
    echo ""
    echo "Please start Docker Desktop first:"
    echo "  1. Open Docker Desktop application"
    echo "  2. Wait for it to fully initialize (1-2 minutes)"
    echo "  3. Run this script again"
    echo ""
    echo "Alternative: Install PostgreSQL locally"
    echo "  sudo apt update"
    echo "  sudo apt install postgresql postgresql-client"
    echo "  sudo systemctl start postgresql"
fi

echo ""
echo "==================================="
echo "Troubleshooting:"
echo "-----------------------------------"
echo "1. Check Docker Desktop status:"
echo "   systemctl --user status docker-desktop"
echo ""
echo "2. Check Docker logs:"
echo "   journalctl --user -u docker-desktop -n 50"
echo ""
echo "3. Try starting Docker manually:"
echo "   systemctl --user start docker-desktop"
echo ""
echo "4. Or use SQLite temporarily:"
echo "   cd apps/api"
echo "   cp .env.sqlite .env"
echo "   npx prisma migrate dev"
echo "==================================="