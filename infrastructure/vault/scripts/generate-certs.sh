#!/bin/bash
# Generate self-signed certificates for Vault (development only)

set -e

CERT_DIR="/home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/vault/certs"
mkdir -p "$CERT_DIR"

# Generate CA private key
openssl genrsa -out "$CERT_DIR/ca.key" 4096

# Generate CA certificate
openssl req -new -x509 -days 3650 -key "$CERT_DIR/ca.key" -out "$CERT_DIR/ca.crt" \
    -subj "/C=DK/ST=Denmark/L=Copenhagen/O=OLGulve/CN=OLGulve Vault CA"

# Generate Vault server private key
openssl genrsa -out "$CERT_DIR/vault.key" 4096

# Generate Vault server certificate request
openssl req -new -key "$CERT_DIR/vault.key" -out "$CERT_DIR/vault.csr" \
    -subj "/C=DK/ST=Denmark/L=Copenhagen/O=OLGulve/CN=vault.olgulve.local"

# Create extensions file for SAN
cat > "$CERT_DIR/vault.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage = digitalSignature, nonRepudiation, keyEncipherment, dataEncipherment
subjectAltName = @alt_names

[alt_names]
DNS.1 = vault.olgulve.local
DNS.2 = vault
DNS.3 = localhost
IP.1 = 127.0.0.1
IP.2 = ::1
EOF

# Sign the certificate
openssl x509 -req -in "$CERT_DIR/vault.csr" \
    -CA "$CERT_DIR/ca.crt" \
    -CAkey "$CERT_DIR/ca.key" \
    -CAcreateserial \
    -out "$CERT_DIR/vault.crt" \
    -days 365 \
    -extfile "$CERT_DIR/vault.ext"

# Set proper permissions
chmod 600 "$CERT_DIR"/*.key
chmod 644 "$CERT_DIR"/*.crt

echo "Certificates generated successfully in $CERT_DIR"
echo "CA Certificate: $CERT_DIR/ca.crt"
echo "Vault Certificate: $CERT_DIR/vault.crt"
echo "Vault Private Key: $CERT_DIR/vault.key"