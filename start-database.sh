#\!/bin/bash

# OL Gulve Project Manager - Database Management Script
# This script provides easy commands for database operations

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo -e "${BLUE}=== $1 ===${NC}"
}

# Check if Docker is running
check_docker() {
    if \! command -v docker &> /dev/null; then
        print_error "Docker is not installed or not in PATH"
        exit 1
    fi
    
    if \! docker info &> /dev/null; then
        print_error "Docker is not running. Please start Docker and try again."
        exit 1
    fi
}

# Start database services
start_database() {
    print_header "Starting Database Services"
    
    check_docker
    
    print_status "Starting PostgreSQL and PgBouncer..."
    docker-compose up -d postgres pgbouncer
    
    # Wait for PostgreSQL to be ready
    print_status "Waiting for PostgreSQL to be ready..."
    timeout=30
    while [ $timeout -gt 0 ]; do
        if docker exec olgulve-postgres pg_isready -h localhost -p 5432 -U olgulve &> /dev/null; then
            print_status "PostgreSQL is ready\!"
            break
        fi
        sleep 1
        ((timeout--))
    done
    
    if [ $timeout -eq 0 ]; then
        print_error "PostgreSQL failed to start within 30 seconds"
        exit 1
    fi
    
    print_status "Database services are running successfully\!"
    print_status "PostgreSQL: localhost:5432"
    print_status "PgBouncer: localhost:6432"
}

# Show database status
status_database() {
    print_header "Database Service Status"
    
    check_docker
    
    echo "Docker Compose Services:"
    docker-compose ps postgres pgbouncer
    
    echo ""
    print_status "Connection Tests:"
    
    # Test PostgreSQL connection
    if docker exec olgulve-postgres pg_isready -h localhost -p 5432 -U olgulve &> /dev/null; then
        print_status "✅ PostgreSQL (port 5432): Ready"
    else
        print_warning "❌ PostgreSQL (port 5432): Not ready"
    fi
    
    # Test PgBouncer connection
    if nc -z localhost 6432 &> /dev/null; then
        print_status "✅ PgBouncer (port 6432): Ready"
    else
        print_warning "❌ PgBouncer (port 6432): Not ready"
    fi
}

# Connect to database
connect_database() {
    print_header "Connecting to Database"
    
    check_docker
    
    print_status "Opening PostgreSQL shell..."
    print_status "Database: olgulve_db"
    print_status "User: olgulve"
    print_status "Type \\q to exit"
    echo ""
    
    docker exec -it olgulve-postgres psql -U olgulve -d olgulve_db
}

# Show help
show_help() {
    echo "OL Gulve Project Manager - Database Management"
    echo ""
    echo "Usage: $0 [COMMAND]"
    echo ""
    echo "Commands:"
    echo "  start     Start database services (PostgreSQL + PgBouncer)"
    echo "  status    Show database service status"
    echo "  connect   Connect to database shell"
    echo "  help      Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 start          # Start the database"
    echo "  $0 status         # Check if database is running"
    echo "  $0 connect        # Open database shell"
}

# Main script logic
case "${1:-help}" in
    start)
        start_database
        ;;
    status)
        status_database
        ;;
    connect)
        connect_database
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        print_error "Unknown command: $1"
        echo ""
        show_help
        exit 1
        ;;
esac
EOF < /dev/null
