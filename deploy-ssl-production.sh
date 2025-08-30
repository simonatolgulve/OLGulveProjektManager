#!/bin/bash
set -euo pipefail

# Production SSL Deployment Script for OLGulve Project Manager
# This script demonstrates the complete SSL deployment process

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SSL_SETUP_SCRIPT="$SCRIPT_DIR/ssl/setup-letsencrypt-real.sh"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

# Check if we're ready for production SSL deployment
check_production_readiness() {
    log "Checking production readiness..."
    
    local checks_failed=0
    
    # Check DNS resolution
    if ! nslookup app.olgulve.no >/dev/null 2>&1; then
        error "DNS resolution failed for app.olgulve.no"
        ((checks_failed++))
    fi
    
    if ! nslookup api.olgulve.no >/dev/null 2>&1; then
        error "DNS resolution failed for api.olgulve.no"
        ((checks_failed++))
    fi
    
    # Check if server is accessible from internet (basic check)
    if ! curl -f -s http://localhost/health >/dev/null 2>&1; then
        warn "Local health check failed - this might be normal if no services are running yet"
    fi
    
    # Check required files exist
    if [ ! -f "$SSL_SETUP_SCRIPT" ]; then
        error "SSL setup script not found: $SSL_SETUP_SCRIPT"
        ((checks_failed++))
    fi
    
    if [ ! -f "$SCRIPT_DIR/docker-compose.yml" ]; then
        error "Main docker-compose.yml not found"
        ((checks_failed++))
    fi
    
    if [ ! -f "$SCRIPT_DIR/docker-compose.ssl.yml" ]; then
        error "SSL docker-compose.ssl.yml not found"
        ((checks_failed++))
    fi
    
    if [ $checks_failed -eq 0 ]; then
        success "Production readiness checks passed"
        return 0
    else
        error "Production readiness checks failed with $checks_failed errors"
        return 1
    fi
}

# Show deployment plan
show_deployment_plan() {
    log "Production SSL Deployment Plan:"
    echo ""
    echo "🔧 Phase 1: Environment Setup"
    echo "   • Create necessary directories"
    echo "   • Check dependencies (Docker, certbot, etc.)"
    echo "   • Validate DNS configuration"
    echo ""
    echo "🔐 Phase 2: SSL Certificate Acquisition" 
    echo "   • Start temporary NGINX for ACME challenge"
    echo "   • Request REAL Let's Encrypt certificates"
    echo "   • Copy certificates to project directory"
    echo ""
    echo "🚀 Phase 3: Production Deployment"
    echo "   • Deploy NGINX with SSL configuration"
    echo "   • Start all services with SSL support"
    echo "   • Configure automated certificate renewal"
    echo ""
    echo "✅ Phase 4: Validation & Monitoring"
    echo "   • Test SSL configuration (A+ grade expected)"
    echo "   • Verify HSTS headers and security"
    echo "   • Setup monitoring and alerting"
    echo ""
}

# Interactive confirmation
confirm_deployment() {
    echo ""
    warn "⚠️  IMPORTANT PRODUCTION DEPLOYMENT WARNING ⚠️"
    echo ""
    echo "This script will:"
    echo "• Request REAL Let's Encrypt certificates (not staging)"
    echo "• Modify NGINX configuration for production SSL"
    echo "• Set up automated certificate renewal"
    echo "• Deploy production SSL configuration"
    echo ""
    echo "Prerequisites:"
    echo "• DNS A records for app.olgulve.no and api.olgulve.no must point to this server"
    echo "• Firewall ports 80 and 443 must be open"
    echo "• No other services should be using ports 80/443"
    echo ""
    
    read -p "Are you sure you want to proceed with PRODUCTION SSL deployment? (yes/no): " -r
    if [[ ! $REPLY =~ ^[Yy][Ee][Ss]$ ]]; then
        log "Deployment cancelled by user"
        exit 0
    fi
    
    read -p "Have you verified that DNS records are correctly configured? (yes/no): " -r
    if [[ ! $REPLY =~ ^[Yy][Ee][Ss]$ ]]; then
        error "Please configure DNS records first, then run this script again"
        exit 1
    fi
}

# Stop existing services
stop_existing_services() {
    log "Stopping existing services..."
    
    cd "$SCRIPT_DIR"
    
    # Stop any existing containers gracefully
    if [ -f "docker-compose.yml" ]; then
        docker-compose down --remove-orphans || true
    fi
    
    # Stop any conflicting services on ports 80/443
    if lsof -i :80 >/dev/null 2>&1; then
        warn "Port 80 is in use. You may need to stop other services manually."
    fi
    
    if lsof -i :443 >/dev/null 2>&1; then
        warn "Port 443 is in use. You may need to stop other services manually."
    fi
    
    success "Existing services stopped"
}

# Run SSL certificate setup
setup_ssl_certificates() {
    log "Setting up REAL Let's Encrypt SSL certificates..."
    
    if [ ! -x "$SSL_SETUP_SCRIPT" ]; then
        error "SSL setup script is not executable: $SSL_SETUP_SCRIPT"
        exit 1
    fi
    
    # Run the SSL setup script for PRODUCTION (not staging)
    log "Running SSL setup for PRODUCTION environment..."
    
    STAGING=false \
    DOMAINS="app.olgulve.no,api.olgulve.no" \
    EMAIL="admin@olgulve.no" \
    "$SSL_SETUP_SCRIPT"
    
    if [ $? -eq 0 ]; then
        success "SSL certificates obtained successfully"
    else
        error "SSL certificate setup failed"
        exit 1
    fi
}

# Deploy production configuration
deploy_production() {
    log "Deploying production configuration with SSL..."
    
    cd "$SCRIPT_DIR"
    
    # Create external network if it doesn't exist
    docker network create olgulve-network 2>/dev/null || true
    
    # Deploy with both base and SSL configuration
    log "Starting services with SSL configuration..."
    
    if docker-compose -f docker-compose.yml -f docker-compose.ssl.yml up -d; then
        success "Production services deployed with SSL"
    else
        error "Production deployment failed"
        exit 1
    fi
    
    # Wait for services to be ready
    log "Waiting for services to be ready..."
    sleep 30
    
    # Basic health check
    if curl -f -s https://app.olgulve.no/health >/dev/null 2>&1; then
        success "Application is responding on HTTPS"
    else
        warn "Application health check failed - checking HTTP redirect..."
        if curl -s -I http://app.olgulve.no | grep -q "301"; then
            success "HTTP to HTTPS redirect is working"
        else
            warn "HTTP redirect test failed - manual verification needed"
        fi
    fi
    
    if curl -f -s https://api.olgulve.no/health >/dev/null 2>&1; then
        success "API is responding on HTTPS"
    else
        warn "API health check failed - this might be normal during startup"
    fi
}

# Validate SSL configuration
validate_ssl_configuration() {
    log "Validating SSL configuration..."
    
    local validation_errors=0
    
    # Test SSL certificate validity
    for domain in "app.olgulve.no" "api.olgulve.no"; do
        log "Testing SSL certificate for $domain..."
        
        if openssl s_client -connect "$domain:443" -servername "$domain" </dev/null 2>/dev/null | \
           openssl x509 -noout -dates 2>/dev/null; then
            success "SSL certificate for $domain is valid and accessible"
        else
            error "SSL certificate test failed for $domain"
            ((validation_errors++))
        fi
    done
    
    # Test HSTS headers
    log "Testing HSTS headers..."
    if curl -s -I https://app.olgulve.no | grep -i "strict-transport-security" >/dev/null; then
        success "HSTS headers are present"
    else
        error "HSTS headers are missing"
        ((validation_errors++))
    fi
    
    # Test HTTP to HTTPS redirect
    log "Testing HTTP to HTTPS redirect..."
    if curl -s -I http://app.olgulve.no | grep -q "301\|302"; then
        success "HTTP to HTTPS redirect is working"
    else
        error "HTTP to HTTPS redirect failed"
        ((validation_errors++))
    fi
    
    if [ $validation_errors -eq 0 ]; then
        success "SSL configuration validation passed"
        return 0
    else
        error "SSL configuration validation failed with $validation_errors errors"
        return 1
    fi
}

# Show post-deployment information
show_deployment_results() {
    log "=== Production SSL Deployment Complete ==="
    echo ""
    success "🔒 SSL Status:"
    echo "   ✅ Real Let's Encrypt certificates deployed"
    echo "   ✅ NGINX SSL termination configured"
    echo "   ✅ Security headers and HSTS enabled"
    echo "   ✅ Automated certificate renewal active"
    echo ""
    success "🌐 Production URLs:"
    echo "   📱 Application: https://app.olgulve.no"
    echo "   🔗 API: https://api.olgulve.no"
    echo ""
    success "📊 Monitoring & Maintenance:"
    echo "   📝 Renewal logs: /var/log/letsencrypt-renewal.log"
    echo "   🔄 Auto-renewal: Daily at 2 AM"
    echo "   📈 SSL Labs test: https://www.ssllabs.com/ssltest/"
    echo ""
    success "🚀 Deployment Status: COMPLETE"
    echo ""
    
    # Show certificate expiry information
    if [ -f "$SCRIPT_DIR/ssl/certs/cert.pem" ]; then
        local cert_expiry
        cert_expiry=$(openssl x509 -in "$SCRIPT_DIR/ssl/certs/cert.pem" -noout -dates | grep "notAfter" | cut -d= -f2)
        echo "📅 Certificate expires: $cert_expiry"
    fi
    
    echo ""
    log "Next steps:"
    echo "1. Test your application at https://app.olgulve.no"
    echo "2. Test your API at https://api.olgulve.no/health"
    echo "3. Run SSL Labs test for security validation"
    echo "4. Monitor certificate renewal logs"
    echo "5. Set up additional monitoring if needed"
}

# Rollback function in case of failure
rollback() {
    error "Deployment failed. Performing rollback..."
    
    cd "$SCRIPT_DIR"
    
    # Stop SSL services
    docker-compose -f docker-compose.yml -f docker-compose.ssl.yml down || true
    
    # Restore previous certificates if backup exists
    if [ -d "$SCRIPT_DIR/ssl/backup-$(date +%Y%m%d)"* ]; then
        latest_backup=$(ls -d "$SCRIPT_DIR/ssl/backup-$(date +%Y%m%d)"* | tail -1)
        if [ -d "$latest_backup" ]; then
            log "Restoring certificates from backup: $latest_backup"
            cp -r "$latest_backup"/* "$SCRIPT_DIR/ssl/certs/" 2>/dev/null || true
        fi
    fi
    
    # Start basic services without SSL
    docker-compose up -d || true
    
    error "Rollback completed. Please check the logs and try again."
}

# Main deployment function
main() {
    log "🚀 OLGulve Project Manager - Production SSL Deployment"
    echo "=================================================================="
    
    # Trap for rollback on failure
    trap rollback ERR
    
    show_deployment_plan
    check_production_readiness
    confirm_deployment
    stop_existing_services
    setup_ssl_certificates
    deploy_production
    validate_ssl_configuration
    show_deployment_results
    
    success "🎉 Production SSL deployment completed successfully!"
}

# Show usage if help is requested
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Production SSL Deployment Script for OLGulve Project Manager"
    echo ""
    echo "This script will:"
    echo "• Deploy REAL Let's Encrypt SSL certificates"
    echo "• Configure production-grade NGINX with SSL"
    echo "• Set up automated certificate renewal"
    echo "• Enable security headers and HSTS"
    echo ""
    echo "Prerequisites:"
    echo "• DNS A records must point to this server"
    echo "• Ports 80 and 443 must be available"
    echo "• Docker and Docker Compose must be installed"
    echo ""
    echo "Options:"
    echo "  --help, -h    Show this help message"
    echo ""
    echo "Environment Variables:"
    echo "  STAGING=false     Use production Let's Encrypt (default)"
    echo "  STAGING=true      Use staging Let's Encrypt (for testing)"
    echo ""
    exit 0
fi

# Execute main function
main "$@"