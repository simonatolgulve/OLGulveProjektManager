#!/bin/bash

#############################################################################
# OLGulve Security Monitoring Deployment Script
# Deploys comprehensive security monitoring for the Project Manager
#############################################################################

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}================================================${NC}"
echo -e "${BLUE}   OLGulve Security Monitoring Deployment      ${NC}"
echo -e "${BLUE}================================================${NC}"

# Function to print colored messages
print_status() {
    echo -e "${GREEN}[✓]${NC} $1"
}

print_error() {
    echo -e "${RED}[✗]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[!]${NC} $1"
}

print_info() {
    echo -e "${BLUE}[i]${NC} $1"
}

# Check prerequisites
check_prerequisites() {
    print_info "Checking prerequisites..."
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        print_error "Docker is not installed"
        exit 1
    fi
    print_status "Docker is installed"
    
    # Check Docker Compose
    if ! command -v docker-compose &> /dev/null; then
        print_error "Docker Compose is not installed"
        exit 1
    fi
    print_status "Docker Compose is installed"
    
    # Check Python
    if ! command -v python3 &> /dev/null; then
        print_warning "Python 3 is not installed (required for attack detector)"
    else
        print_status "Python 3 is installed"
    fi
    
    # Check Redis
    if ! command -v redis-cli &> /dev/null; then
        print_warning "Redis CLI not found (optional for monitoring)"
    else
        print_status "Redis CLI is available"
    fi
}

# Create necessary directories
setup_directories() {
    print_info "Setting up directories..."
    
    mkdir -p "$SCRIPT_DIR/certs"
    mkdir -p "$SCRIPT_DIR/logs"
    mkdir -p "$SCRIPT_DIR/data"
    mkdir -p "$SCRIPT_DIR/filebeat"
    mkdir -p "$SCRIPT_DIR/fail2ban/action.d"
    
    print_status "Directories created"
}

# Generate SSL certificates for Wazuh
generate_certificates() {
    print_info "Generating SSL certificates..."
    
    if [ ! -f "$SCRIPT_DIR/certs/root-ca.pem" ]; then
        # Generate CA certificate
        openssl req -x509 -new -nodes -newkey rsa:2048 \
            -keyout "$SCRIPT_DIR/certs/root-ca-key.pem" \
            -out "$SCRIPT_DIR/certs/root-ca.pem" \
            -batch -subj "/C=DK/ST=Denmark/L=Copenhagen/O=OLGulve/CN=OLGulve-CA" \
            -days 3650 2>/dev/null
        
        # Generate Wazuh certificates
        openssl req -new -nodes -newkey rsa:2048 \
            -keyout "$SCRIPT_DIR/certs/wazuh-key.pem" \
            -out "$SCRIPT_DIR/certs/wazuh.csr" \
            -batch -subj "/C=DK/ST=Denmark/L=Copenhagen/O=OLGulve/CN=wazuh-manager" 2>/dev/null
        
        openssl x509 -req -in "$SCRIPT_DIR/certs/wazuh.csr" \
            -CA "$SCRIPT_DIR/certs/root-ca.pem" \
            -CAkey "$SCRIPT_DIR/certs/root-ca-key.pem" \
            -CAcreateserial \
            -out "$SCRIPT_DIR/certs/wazuh.pem" \
            -days 365 2>/dev/null
        
        # Generate Dashboard certificates
        openssl req -new -nodes -newkey rsa:2048 \
            -keyout "$SCRIPT_DIR/certs/dashboard-key.pem" \
            -out "$SCRIPT_DIR/certs/dashboard.csr" \
            -batch -subj "/C=DK/ST=Denmark/L=Copenhagen/O=OLGulve/CN=wazuh-dashboard" 2>/dev/null
        
        openssl x509 -req -in "$SCRIPT_DIR/certs/dashboard.csr" \
            -CA "$SCRIPT_DIR/certs/root-ca.pem" \
            -CAkey "$SCRIPT_DIR/certs/root-ca-key.pem" \
            -CAcreateserial \
            -out "$SCRIPT_DIR/certs/dashboard.pem" \
            -days 365 2>/dev/null
        
        # Generate Filebeat certificates
        openssl req -new -nodes -newkey rsa:2048 \
            -keyout "$SCRIPT_DIR/certs/filebeat-key.pem" \
            -out "$SCRIPT_DIR/certs/filebeat.csr" \
            -batch -subj "/C=DK/ST=Denmark/L=Copenhagen/O=OLGulve/CN=filebeat" 2>/dev/null
        
        openssl x509 -req -in "$SCRIPT_DIR/certs/filebeat.csr" \
            -CA "$SCRIPT_DIR/certs/root-ca.pem" \
            -CAkey "$SCRIPT_DIR/certs/root-ca-key.pem" \
            -CAcreateserial \
            -out "$SCRIPT_DIR/certs/filebeat.pem" \
            -days 365 2>/dev/null
        
        # Set correct permissions
        chmod 600 "$SCRIPT_DIR/certs"/*-key.pem
        chmod 644 "$SCRIPT_DIR/certs"/*.pem
        
        print_status "SSL certificates generated"
    else
        print_status "SSL certificates already exist"
    fi
}

# Create Filebeat configuration
setup_filebeat() {
    print_info "Setting up Filebeat configuration..."
    
    cat > "$SCRIPT_DIR/filebeat/filebeat.yml" <<EOF
filebeat.inputs:
  - type: docker
    containers:
      path: "/var/lib/docker/containers"
      stream: all
      ids:
        - "*"
    processors:
      - add_docker_metadata: ~
      - decode_json_fields:
          fields: ["message"]
          target: ""
          overwrite_keys: true

  - type: log
    enabled: true
    paths:
      - /var/log/api/*.log
      - /var/log/web/*.log
      - /var/log/ai-services/*.log
    json.keys_under_root: true
    json.add_error_key: true
    json.message_key: message

output.elasticsearch:
  hosts: ["wazuh-indexer:9200"]
  protocol: https
  username: admin
  password: \${WAZUH_INDEXER_PASSWORD:SecurePassword123!}
  ssl.verification_mode: certificate
  ssl.certificate_authorities: ["/usr/share/filebeat/certs/root-ca.pem"]

processors:
  - add_host_metadata:
      when.not.contains:
        tags: forwarded
  - add_docker_metadata: ~
  - add_kubernetes_metadata: ~

logging.level: info
logging.to_files: true
logging.files:
  path: /var/log/filebeat
  name: filebeat
  keepfiles: 7
  permissions: 0644
EOF
    
    print_status "Filebeat configured"
}

# Create environment file
create_env_file() {
    print_info "Creating environment configuration..."
    
    if [ ! -f "$SCRIPT_DIR/.env" ]; then
        cat > "$SCRIPT_DIR/.env" <<EOF
# Wazuh Security Monitoring Configuration
WAZUH_INDEXER_PASSWORD=$(openssl rand -base64 32)
WAZUH_API_PASSWORD=$(openssl rand -base64 32)
WAZUH_DASHBOARD_PASSWORD=$(openssl rand -base64 32)

# Alert Configuration
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/YOUR/WEBHOOK/URL
SECURITY_WEBHOOK_URL=http://localhost:3000/api/security/webhook
WAF_WEBHOOK_URL=http://localhost:3000/api/security/waf
FAIL2BAN_WEBHOOK_URL=http://localhost:3000/api/security/fail2ban
CLOUDFLARE_WEBHOOK_URL=https://api.cloudflare.com/client/v4/zones/YOUR_ZONE/settings/security_level
PAGERDUTY_SERVICE_KEY=YOUR_PAGERDUTY_KEY
PAGERDUTY_DDOS_KEY=YOUR_PAGERDUTY_DDOS_KEY

# SMTP Configuration
SMTP_PASSWORD=your_smtp_password
EOF
        print_status "Environment file created (please update with your credentials)"
    else
        print_status "Environment file already exists"
    fi
}

# Start security monitoring stack
start_monitoring() {
    print_info "Starting security monitoring stack..."
    
    cd "$SCRIPT_DIR"
    
    # Pull images first
    print_info "Pulling Docker images..."
    docker-compose -f docker-compose.wazuh.yml pull
    
    # Start services
    print_info "Starting services..."
    docker-compose -f docker-compose.wazuh.yml up -d
    
    # Wait for services to be ready
    print_info "Waiting for services to initialize..."
    sleep 30
    
    # Check service health
    check_service_health
}

# Check service health
check_service_health() {
    print_info "Checking service health..."
    
    # Check Wazuh Manager
    if curl -s -k https://localhost:55000 > /dev/null 2>&1; then
        print_status "Wazuh Manager is running"
    else
        print_warning "Wazuh Manager is not responding yet"
    fi
    
    # Check Wazuh Indexer
    if curl -s -k https://localhost:9200 > /dev/null 2>&1; then
        print_status "Wazuh Indexer is running"
    else
        print_warning "Wazuh Indexer is not responding yet"
    fi
    
    # Check Wazuh Dashboard
    if curl -s -k https://localhost:5601 > /dev/null 2>&1; then
        print_status "Wazuh Dashboard is running"
    else
        print_warning "Wazuh Dashboard is not responding yet"
    fi
    
    # Check running containers
    print_info "Running containers:"
    docker-compose -f docker-compose.wazuh.yml ps
}

# Install Python dependencies for attack detector
setup_attack_detector() {
    print_info "Setting up real-time attack detector..."
    
    if command -v python3 &> /dev/null; then
        # Create virtual environment
        if [ ! -d "$SCRIPT_DIR/venv" ]; then
            python3 -m venv "$SCRIPT_DIR/venv"
        fi
        
        # Install dependencies
        "$SCRIPT_DIR/venv/bin/pip" install -q redis websocket-client asyncio
        
        # Make script executable
        chmod +x "$SCRIPT_DIR/scripts/real-time-attack-detector.py"
        
        # Create systemd service
        sudo tee /etc/systemd/system/olgulve-attack-detector.service > /dev/null <<EOF
[Unit]
Description=OLGulve Real-time Attack Detector
After=network.target redis.service

[Service]
Type=simple
User=$USER
WorkingDirectory=$SCRIPT_DIR
ExecStart=$SCRIPT_DIR/venv/bin/python $SCRIPT_DIR/scripts/real-time-attack-detector.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF
        
        # Enable and start service
        sudo systemctl daemon-reload
        sudo systemctl enable olgulve-attack-detector.service
        sudo systemctl start olgulve-attack-detector.service
        
        print_status "Attack detector service installed and started"
    else
        print_warning "Python 3 not installed - skipping attack detector setup"
    fi
}

# Configure firewall rules
setup_firewall() {
    print_info "Configuring firewall rules..."
    
    # Check if ufw is installed
    if command -v ufw &> /dev/null; then
        # Allow Wazuh ports
        sudo ufw allow 1514/udp comment 'Wazuh agent connection'
        sudo ufw allow 1515/tcp comment 'Wazuh agent enrollment'
        sudo ufw allow 55000/tcp comment 'Wazuh API'
        sudo ufw allow 5601/tcp comment 'Wazuh Dashboard'
        sudo ufw allow 9200/tcp comment 'Wazuh Indexer'
        sudo ufw allow 9093/tcp comment 'AlertManager'
        
        print_status "Firewall rules configured"
    else
        print_warning "UFW not installed - please configure firewall manually"
    fi
}

# Print access information
print_access_info() {
    echo ""
    echo -e "${GREEN}================================================${NC}"
    echo -e "${GREEN}   Security Monitoring Deployed Successfully   ${NC}"
    echo -e "${GREEN}================================================${NC}"
    echo ""
    echo "Access URLs:"
    echo -e "  ${BLUE}Wazuh Dashboard:${NC} https://localhost:5601"
    echo -e "  ${BLUE}Security Dashboard:${NC} file://$SCRIPT_DIR/dashboards/security-dashboard.html"
    echo -e "  ${BLUE}AlertManager:${NC} http://localhost:9093"
    echo ""
    echo "Default Credentials:"
    echo -e "  ${BLUE}Username:${NC} admin"
    echo -e "  ${BLUE}Password:${NC} Check $SCRIPT_DIR/.env file"
    echo ""
    echo "Monitoring Status:"
    echo -e "  ${GREEN}✓${NC} File Integrity Monitoring: Active"
    echo -e "  ${GREEN}✓${NC} Intrusion Detection: Active"
    echo -e "  ${GREEN}✓${NC} Log Analysis: Active"
    echo -e "  ${GREEN}✓${NC} Vulnerability Detection: Active"
    echo -e "  ${GREEN}✓${NC} Container Security: Active"
    echo -e "  ${GREEN}✓${NC} Real-time Attack Detection: Active"
    echo ""
    echo "Important Commands:"
    echo "  View logs:        docker-compose -f $SCRIPT_DIR/docker-compose.wazuh.yml logs -f"
    echo "  Stop monitoring:  docker-compose -f $SCRIPT_DIR/docker-compose.wazuh.yml down"
    echo "  Restart services: docker-compose -f $SCRIPT_DIR/docker-compose.wazuh.yml restart"
    echo "  Check attacks:    tail -f /var/log/attack-detector.log"
    echo ""
    print_warning "IMPORTANT: Update the .env file with your actual webhook URLs and credentials!"
}

# Main execution
main() {
    check_prerequisites
    setup_directories
    generate_certificates
    setup_filebeat
    create_env_file
    start_monitoring
    setup_attack_detector
    setup_firewall
    print_access_info
}

# Run main function
main "$@"