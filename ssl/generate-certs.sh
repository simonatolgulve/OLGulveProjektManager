#!/bin/bash
set -euo pipefail

# SSL Certificate Generation Script for OLGulve
# Supports both self-signed certificates for development and Let's Encrypt for production

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERTS_DIR="$SCRIPT_DIR/certs"
PRIVATE_DIR="$SCRIPT_DIR/private"

# Configuration
DOMAIN="${DOMAIN:-app.olgulve.no}"
COUNTRY="${COUNTRY:-DK}"
STATE="${STATE:-Copenhagen}"
CITY="${CITY:-Copenhagen}"
ORG="${ORG:-OLGulve}"
ORG_UNIT="${ORG_UNIT:-IT Department}"
EMAIL="${EMAIL:-admin@olgulve.no}"
KEY_SIZE="${KEY_SIZE:-4096}"
CERT_DAYS="${CERT_DAYS:-365}"

# Colors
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

# Create directories
create_directories() {
    log "Creating certificate directories..."
    
    mkdir -p "$CERTS_DIR"
    mkdir -p "$PRIVATE_DIR"
    
    # Set secure permissions
    chmod 755 "$CERTS_DIR"
    chmod 700 "$PRIVATE_DIR"
    
    success "Certificate directories created"
}

# Generate self-signed certificates
generate_self_signed() {
    local domain="$1"
    local cert_file="$CERTS_DIR/${domain}.pem"
    local key_file="$PRIVATE_DIR/${domain}.key"
    local config_file="/tmp/${domain}.conf"
    
    log "Generating self-signed certificate for $domain..."
    
    # Create OpenSSL configuration
    cat > "$config_file" << EOF
[req]
default_bits = $KEY_SIZE
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = v3_req

[dn]
C=$COUNTRY
ST=$STATE
L=$CITY
O=$ORG
OU=$ORG_UNIT
CN=$domain
emailAddress=$EMAIL

[v3_req]
basicConstraints = CA:FALSE
keyUsage = nonRepudiation, digitalSignature, keyEncipherment
subjectAltName = @alt_names

[alt_names]
DNS.1 = $domain
DNS.2 = *.$domain
DNS.3 = localhost
IP.1 = 127.0.0.1
IP.2 = ::1
EOF

    # Generate private key
    log "Generating private key..."
    openssl genrsa -out "$key_file" $KEY_SIZE
    chmod 600 "$key_file"
    
    # Generate certificate
    log "Generating certificate..."
    openssl req -new -x509 -key "$key_file" -out "$cert_file" \
        -days $CERT_DAYS -config "$config_file" -extensions v3_req
    chmod 644 "$cert_file"
    
    # Clean up
    rm -f "$config_file"
    
    success "Self-signed certificate generated for $domain"
}

# Generate ECC (Elliptic Curve) certificates for better performance
generate_ecc_cert() {
    local domain="$1"
    local cert_file="$CERTS_DIR/${domain}-ecc.pem"
    local key_file="$PRIVATE_DIR/${domain}-ecc.key"
    local config_file="/tmp/${domain}-ecc.conf"
    
    log "Generating ECC certificate for $domain..."
    
    # Create OpenSSL configuration
    cat > "$config_file" << EOF
[req]
default_bits = 256
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = v3_req

[dn]
C=$COUNTRY
ST=$STATE
L=$CITY
O=$ORG
OU=$ORG_UNIT
CN=$domain
emailAddress=$EMAIL

[v3_req]
basicConstraints = CA:FALSE
keyUsage = nonRepudiation, digitalSignature, keyEncipherment
subjectAltName = @alt_names

[alt_names]
DNS.1 = $domain
DNS.2 = *.$domain
DNS.3 = localhost
IP.1 = 127.0.0.1
IP.2 = ::1
EOF

    # Generate ECC private key (P-256 curve)
    log "Generating ECC private key..."
    openssl ecparam -genkey -name prime256v1 -out "$key_file"
    chmod 600 "$key_file"
    
    # Generate ECC certificate
    log "Generating ECC certificate..."
    openssl req -new -x509 -key "$key_file" -out "$cert_file" \
        -days $CERT_DAYS -config "$config_file" -extensions v3_req
    chmod 644 "$cert_file"
    
    # Clean up
    rm -f "$config_file"
    
    success "ECC certificate generated for $domain"
}

# Install Let's Encrypt certificates
install_letsencrypt() {
    local domain="$1"
    local email="$2"
    
    log "Installing Let's Encrypt certificates for $domain..."
    
    # Check if certbot is installed
    if ! command -v certbot &> /dev/null; then
        error "Certbot is not installed. Please install it first:"
        echo "  Ubuntu/Debian: sudo apt-get install certbot"
        echo "  CentOS/RHEL: sudo yum install certbot"
        return 1
    fi
    
    # Stop NGINX if running
    if systemctl is-active --quiet nginx; then
        log "Stopping NGINX for certificate generation..."
        sudo systemctl stop nginx
    fi
    
    # Generate certificates using standalone mode
    log "Requesting Let's Encrypt certificate..."
    sudo certbot certonly --standalone \
        --agree-tos \
        --no-eff-email \
        --email "$email" \
        -d "$domain" \
        --non-interactive
    
    if [ $? -eq 0 ]; then
        # Copy certificates to our directory
        sudo cp "/etc/letsencrypt/live/$domain/fullchain.pem" "$CERTS_DIR/olgulve.pem"
        sudo cp "/etc/letsencrypt/live/$domain/privkey.pem" "$PRIVATE_DIR/olgulve.key"
        
        # Fix permissions
        sudo chown "$(whoami):$(whoami)" "$CERTS_DIR/olgulve.pem" "$PRIVATE_DIR/olgulve.key"
        chmod 644 "$CERTS_DIR/olgulve.pem"
        chmod 600 "$PRIVATE_DIR/olgulve.key"
        
        success "Let's Encrypt certificates installed"
        
        # Set up auto-renewal
        setup_auto_renewal "$domain"
    else
        error "Failed to obtain Let's Encrypt certificate"
        return 1
    fi
}

# Set up automatic certificate renewal
setup_auto_renewal() {
    local domain="$1"
    
    log "Setting up automatic certificate renewal..."
    
    # Create renewal hook script
    cat > "$SCRIPT_DIR/renewal-hook.sh" << 'EOF'
#!/bin/bash
# Let's Encrypt renewal hook for OLGulve

DOMAIN="$1"
CERTS_DIR="/path/to/ssl/certs"
PRIVATE_DIR="/path/to/ssl/private"

# Copy renewed certificates
cp "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" "$CERTS_DIR/olgulve.pem"
cp "/etc/letsencrypt/live/$DOMAIN/privkey.pem" "$PRIVATE_DIR/olgulve.key"

# Fix permissions
chown nginx:nginx "$CERTS_DIR/olgulve.pem" "$PRIVATE_DIR/olgulve.key"
chmod 644 "$CERTS_DIR/olgulve.pem"
chmod 600 "$PRIVATE_DIR/olgulve.key"

# Reload NGINX
systemctl reload nginx

echo "Certificates renewed and NGINX reloaded"
EOF
    
    chmod +x "$SCRIPT_DIR/renewal-hook.sh"
    
    # Update paths in hook script
    sed -i "s|/path/to/ssl/certs|$CERTS_DIR|g" "$SCRIPT_DIR/renewal-hook.sh"
    sed -i "s|/path/to/ssl/private|$PRIVATE_DIR|g" "$SCRIPT_DIR/renewal-hook.sh"
    
    # Add cron job for renewal
    local cron_job="0 2 * * * /usr/bin/certbot renew --quiet --deploy-hook '$SCRIPT_DIR/renewal-hook.sh $domain'"
    
    # Check if cron job already exists
    if ! crontab -l 2>/dev/null | grep -q "certbot renew"; then
        (crontab -l 2>/dev/null; echo "$cron_job") | crontab -
        success "Auto-renewal cron job added"
    else
        warn "Auto-renewal cron job already exists"
    fi
}

# Generate DH parameters for enhanced security
generate_dhparam() {
    local dhparam_file="$CERTS_DIR/dhparam.pem"
    
    if [ -f "$dhparam_file" ]; then
        log "DH parameters already exist, skipping..."
        return 0
    fi
    
    log "Generating DH parameters (this may take a while)..."
    openssl dhparam -out "$dhparam_file" 2048
    chmod 644 "$dhparam_file"
    
    success "DH parameters generated"
}

# Verify certificate
verify_certificate() {
    local cert_file="$1"
    
    log "Verifying certificate: $cert_file"
    
    if [ ! -f "$cert_file" ]; then
        error "Certificate file not found: $cert_file"
        return 1
    fi
    
    # Check certificate validity
    local expiry_date
    expiry_date=$(openssl x509 -in "$cert_file" -noout -enddate | cut -d= -f2)
    
    log "Certificate expires: $expiry_date"
    
    # Check if certificate will expire in next 30 days
    local expiry_epoch
    expiry_epoch=$(date -d "$expiry_date" +%s)
    local current_epoch
    current_epoch=$(date +%s)
    local days_to_expiry
    days_to_expiry=$(( (expiry_epoch - current_epoch) / 86400 ))
    
    if [ $days_to_expiry -lt 30 ]; then
        warn "Certificate expires in $days_to_expiry days - consider renewal"
    else
        success "Certificate is valid for $days_to_expiry days"
    fi
    
    # Verify certificate chain
    openssl x509 -in "$cert_file" -text -noout | head -20
}

# Show usage
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  self-signed     Generate self-signed certificates"
    echo "  letsencrypt     Install Let's Encrypt certificates"
    echo "  verify          Verify existing certificates"
    echo "  dhparam         Generate DH parameters"
    echo ""
    echo "Options:"
    echo "  --domain DOMAIN         Domain name (default: app.olgulve.no)"
    echo "  --email EMAIL          Email for Let's Encrypt (default: admin@olgulve.no)"
    echo "  --key-size SIZE        RSA key size (default: 4096)"
    echo "  --cert-days DAYS       Certificate validity days (default: 365)"
    echo ""
    echo "Environment variables:"
    echo "  DOMAIN                 Domain name"
    echo "  EMAIL                  Email address"
    echo "  KEY_SIZE               RSA key size"
    echo "  CERT_DAYS              Certificate validity period"
}

# Parse command line arguments
COMMAND=""

while [[ $# -gt 0 ]]; do
    case $1 in
        self-signed|letsencrypt|verify|dhparam)
            COMMAND="$1"
            shift
            ;;
        --domain)
            DOMAIN="$2"
            shift 2
            ;;
        --email)
            EMAIL="$2"
            shift 2
            ;;
        --key-size)
            KEY_SIZE="$2"
            shift 2
            ;;
        --cert-days)
            CERT_DAYS="$2"
            shift 2
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            error "Unknown option: $1"
            usage
            exit 1
            ;;
    esac
done

# Main execution
main() {
    log "SSL Certificate Manager for OLGulve"
    log "Domain: $DOMAIN"
    log "Email: $EMAIL"
    
    create_directories
    
    case "$COMMAND" in
        self-signed)
            generate_self_signed "$DOMAIN"
            generate_ecc_cert "$DOMAIN"
            generate_dhparam
            verify_certificate "$CERTS_DIR/olgulve.pem"
            ;;
        letsencrypt)
            install_letsencrypt "$DOMAIN" "$EMAIL"
            generate_dhparam
            verify_certificate "$CERTS_DIR/olgulve.pem"
            ;;
        verify)
            verify_certificate "$CERTS_DIR/olgulve.pem"
            if [ -f "$CERTS_DIR/olgulve-ecc.pem" ]; then
                verify_certificate "$CERTS_DIR/olgulve-ecc.pem"
            fi
            ;;
        dhparam)
            generate_dhparam
            ;;
        "")
            log "No command specified, generating self-signed certificates..."
            generate_self_signed "$DOMAIN"
            generate_ecc_cert "$DOMAIN"
            generate_dhparam
            verify_certificate "$CERTS_DIR/olgulve.pem"
            ;;
        *)
            error "Invalid command: $COMMAND"
            usage
            exit 1
            ;;
    esac
    
    success "SSL certificate operations completed"
}

# Run main function
main "$@"