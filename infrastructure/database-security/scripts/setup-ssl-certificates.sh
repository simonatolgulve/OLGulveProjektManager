#!/bin/bash
# SSL Certificate Setup Script for PostgreSQL Security
# OLGulve Project Manager - Database Security Implementation
# Generated: 2025-08-26

set -euo pipefail

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SSL_DIR="/etc/ssl/postgresql"
CERT_VALIDITY_DAYS=3650
ORGANIZATION="OLGulve Project Manager"
COUNTRY="DK"
STATE="Capital Region"
CITY="Copenhagen"
DOMAIN="olgulve-db.local"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo -e "${BLUE}[SSL SETUP]${NC} $1"
}

# Check if running as root
check_root() {
    if [[ $EUID -ne 0 ]]; then
        print_error "This script must be run as root"
        exit 1
    fi
}

# Create SSL directory structure
create_ssl_directories() {
    print_status "Creating SSL directory structure..."
    
    mkdir -p "$SSL_DIR"/{certs,private,csr,archive}
    chmod 755 "$SSL_DIR"
    chmod 700 "$SSL_DIR/private"
    chmod 755 "$SSL_DIR/certs"
    chmod 755 "$SSL_DIR/csr"
    chmod 755 "$SSL_DIR/archive"
    
    print_status "SSL directories created successfully"
}

# Generate Certificate Authority (CA)
generate_ca() {
    print_status "Generating Certificate Authority (CA)..."
    
    # Generate CA private key
    openssl genrsa -out "$SSL_DIR/private/ca.key" 4096
    chmod 600 "$SSL_DIR/private/ca.key"
    
    # Generate CA certificate
    openssl req -new -x509 -days "$CERT_VALIDITY_DAYS" \
        -key "$SSL_DIR/private/ca.key" \
        -out "$SSL_DIR/certs/ca.crt" \
        -subj "/C=$COUNTRY/ST=$STATE/L=$CITY/O=$ORGANIZATION/OU=Database CA/CN=OLGulve DB CA"
    
    chmod 644 "$SSL_DIR/certs/ca.crt"
    print_status "CA certificate generated successfully"
}

# Generate server certificate
generate_server_cert() {
    print_status "Generating PostgreSQL server certificate..."
    
    # Generate server private key
    openssl genrsa -out "$SSL_DIR/private/server.key" 4096
    chmod 600 "$SSL_DIR/private/server.key"
    
    # Create server certificate request
    openssl req -new -key "$SSL_DIR/private/server.key" \
        -out "$SSL_DIR/csr/server.csr" \
        -subj "/C=$COUNTRY/ST=$STATE/L=$CITY/O=$ORGANIZATION/OU=Database Server/CN=$DOMAIN"
    
    # Create certificate extensions file
    cat > "$SSL_DIR/server.ext" << EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage = digitalSignature, nonRepudiation, keyEncipherment, dataEncipherment
subjectAltName = @alt_names

[alt_names]
DNS.1 = $DOMAIN
DNS.2 = postgres
DNS.3 = localhost
DNS.4 = *.postgres
IP.1 = 127.0.0.1
IP.2 = 172.20.0.10
EOF
    
    # Sign server certificate with CA
    openssl x509 -req -in "$SSL_DIR/csr/server.csr" \
        -CA "$SSL_DIR/certs/ca.crt" \
        -CAkey "$SSL_DIR/private/ca.key" \
        -CAcreateserial \
        -out "$SSL_DIR/certs/server.crt" \
        -days "$CERT_VALIDITY_DAYS" \
        -extensions v3_req \
        -extfile "$SSL_DIR/server.ext"
    
    chmod 644 "$SSL_DIR/certs/server.crt"
    print_status "Server certificate generated successfully"
}

# Generate client certificates
generate_client_cert() {
    local client_name="$1"
    local client_cn="${2:-$client_name}"
    
    print_status "Generating client certificate for: $client_name"
    
    # Generate client private key
    openssl genrsa -out "$SSL_DIR/private/${client_name}.key" 4096
    chmod 600 "$SSL_DIR/private/${client_name}.key"
    
    # Create client certificate request
    openssl req -new -key "$SSL_DIR/private/${client_name}.key" \
        -out "$SSL_DIR/csr/${client_name}.csr" \
        -subj "/C=$COUNTRY/ST=$STATE/L=$CITY/O=$ORGANIZATION/OU=Database Client/CN=$client_cn"
    
    # Create client certificate extensions
    cat > "$SSL_DIR/${client_name}.ext" << EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = clientAuth
EOF
    
    # Sign client certificate with CA
    openssl x509 -req -in "$SSL_DIR/csr/${client_name}.csr" \
        -CA "$SSL_DIR/certs/ca.crt" \
        -CAkey "$SSL_DIR/private/ca.key" \
        -CAcreateserial \
        -out "$SSL_DIR/certs/${client_name}.crt" \
        -days "$CERT_VALIDITY_DAYS" \
        -extensions v3_req \
        -extfile "$SSL_DIR/${client_name}.ext"
    
    chmod 644 "$SSL_DIR/certs/${client_name}.crt"
    print_status "Client certificate for $client_name generated successfully"
}

# Generate DH parameters for enhanced security
generate_dhparams() {
    print_status "Generating DH parameters (this may take a while)..."
    
    openssl dhparam -out "$SSL_DIR/certs/dhparam.pem" 2048
    chmod 644 "$SSL_DIR/certs/dhparam.pem"
    
    print_status "DH parameters generated successfully"
}

# Generate certificate revocation list
generate_crl() {
    print_status "Generating Certificate Revocation List (CRL)..."
    
    # Create CRL configuration
    cat > "$SSL_DIR/crl.conf" << EOF
[ca]
default_ca = CA_default

[CA_default]
database = $SSL_DIR/index.txt
serial = $SSL_DIR/serial
crlnumber = $SSL_DIR/crlnumber
certificate = $SSL_DIR/certs/ca.crt
private_key = $SSL_DIR/private/ca.key
default_days = 365
default_crl_days = 30
default_md = sha256
policy = policy_any

[policy_any]
countryName = optional
stateOrProvinceName = optional
organizationName = optional
organizationalUnitName = optional
commonName = supplied
emailAddress = optional
EOF
    
    # Initialize CRL database files
    touch "$SSL_DIR/index.txt"
    echo 01 > "$SSL_DIR/serial"
    echo 01 > "$SSL_DIR/crlnumber"
    
    # Generate CRL
    openssl ca -config "$SSL_DIR/crl.conf" -gencrl -out "$SSL_DIR/certs/server.crl"
    chmod 644 "$SSL_DIR/certs/server.crl"
    
    print_status "CRL generated successfully"
}

# Set proper ownership
set_ownership() {
    print_status "Setting proper file ownership..."
    
    # Set ownership to postgres user
    chown -R postgres:postgres "$SSL_DIR"
    
    # Verify ownership
    ls -la "$SSL_DIR"
    ls -la "$SSL_DIR/private"
    ls -la "$SSL_DIR/certs"
    
    print_status "File ownership set successfully"
}

# Verify certificates
verify_certificates() {
    print_status "Verifying generated certificates..."
    
    # Verify CA certificate
    openssl x509 -in "$SSL_DIR/certs/ca.crt" -text -noout > /dev/null
    if [ $? -eq 0 ]; then
        print_status "CA certificate is valid"
    else
        print_error "CA certificate verification failed"
        exit 1
    fi
    
    # Verify server certificate
    openssl verify -CAfile "$SSL_DIR/certs/ca.crt" "$SSL_DIR/certs/server.crt"
    if [ $? -eq 0 ]; then
        print_status "Server certificate is valid"
    else
        print_error "Server certificate verification failed"
        exit 1
    fi
    
    # Check certificate expiry
    expiry_date=$(openssl x509 -in "$SSL_DIR/certs/server.crt" -noout -enddate | cut -d= -f2)
    print_status "Server certificate expires on: $expiry_date"
}

# Create certificate monitoring script
create_monitoring_script() {
    print_status "Creating certificate monitoring script..."
    
    cat > "$SSL_DIR/../scripts/monitor-certificates.sh" << 'EOF'
#!/bin/bash
# Certificate Monitoring Script
# Checks SSL certificate expiry and sends alerts

SSL_DIR="/etc/ssl/postgresql"
ALERT_DAYS=30
LOG_FILE="/var/log/postgresql/ssl-monitor.log"

check_certificate_expiry() {
    local cert_file="$1"
    local cert_name="$2"
    
    if [ ! -f "$cert_file" ]; then
        echo "$(date): ERROR - Certificate file not found: $cert_file" >> "$LOG_FILE"
        return 1
    fi
    
    # Get expiry date in seconds since epoch
    expiry_epoch=$(openssl x509 -in "$cert_file" -noout -enddate | cut -d= -f2 | xargs -I{} date -d "{}" +%s)
    current_epoch=$(date +%s)
    days_until_expiry=$(( (expiry_epoch - current_epoch) / 86400 ))
    
    if [ "$days_until_expiry" -lt "$ALERT_DAYS" ]; then
        echo "$(date): WARNING - $cert_name certificate expires in $days_until_expiry days" >> "$LOG_FILE"
        # Send alert (implement your notification method here)
        # Example: send email, Slack notification, etc.
        return 2
    else
        echo "$(date): INFO - $cert_name certificate is valid for $days_until_expiry more days" >> "$LOG_FILE"
        return 0
    fi
}

# Check all certificates
check_certificate_expiry "$SSL_DIR/certs/ca.crt" "CA"
check_certificate_expiry "$SSL_DIR/certs/server.crt" "Server"

# Check client certificates
for cert in "$SSL_DIR/certs"/*.crt; do
    if [[ "$cert" != *"ca.crt" && "$cert" != *"server.crt" ]]; then
        cert_name=$(basename "$cert" .crt)
        check_certificate_expiry "$cert" "Client-$cert_name"
    fi
done
EOF
    
    chmod +x "$SSL_DIR/../scripts/monitor-certificates.sh"
    print_status "Certificate monitoring script created"
}

# Main execution function
main() {
    print_header "PostgreSQL SSL Certificate Setup Starting..."
    
    # Check prerequisites
    check_root
    
    # Check if OpenSSL is installed
    if ! command -v openssl &> /dev/null; then
        print_error "OpenSSL is not installed. Please install it first."
        exit 1
    fi
    
    # Create directory structure
    create_ssl_directories
    
    # Generate certificates
    generate_ca
    generate_server_cert
    
    # Generate client certificates for different services
    generate_client_cert "pgbouncer" "pgbouncer"
    generate_client_cert "app_user" "app_user"
    generate_client_cert "backup_user" "backup_user"
    generate_client_cert "monitoring" "monitoring_user"
    generate_client_cert "replication" "replication"
    
    # Generate security enhancements
    generate_dhparams
    generate_crl
    
    # Set proper ownership
    set_ownership
    
    # Verify certificates
    verify_certificates
    
    # Create monitoring script
    create_monitoring_script
    
    print_header "SSL Certificate Setup Complete!"
    print_status "Certificates location: $SSL_DIR"
    print_status "Remember to:"
    print_status "1. Update PostgreSQL configuration to use SSL"
    print_status "2. Update PgBouncer configuration for SSL"
    print_status "3. Configure application to use client certificates"
    print_status "4. Set up certificate renewal process"
    print_status "5. Test SSL connections"
    
    # Display certificate information
    echo ""
    print_header "Certificate Information:"
    echo "CA Certificate:"
    openssl x509 -in "$SSL_DIR/certs/ca.crt" -noout -subject -dates
    echo ""
    echo "Server Certificate:"
    openssl x509 -in "$SSL_DIR/certs/server.crt" -noout -subject -dates
}

# Trap errors and cleanup
trap 'print_error "Script failed on line $LINENO"' ERR

# Run main function
main "$@"