#!/bin/bash
set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}=== OLGulve Vault Security Setup ===${NC}"
echo -e "${YELLOW}Initializing HashiCorp Vault for secure secrets management${NC}"

# Configuration
VAULT_ADDR="https://127.0.0.1:8200"
VAULT_KEYS_FILE="/vault/data/vault-keys.json"
VAULT_TOKEN_FILE="/vault/data/root-token.txt"

# Wait for Vault to be ready
echo "Waiting for Vault to be ready..."
until curl -sk ${VAULT_ADDR}/v1/sys/health > /dev/null 2>&1; do
    sleep 2
done

# Check if Vault is already initialized
if curl -sk ${VAULT_ADDR}/v1/sys/init | grep -q '"initialized":true'; then
    echo -e "${YELLOW}Vault is already initialized${NC}"
else
    echo -e "${GREEN}Initializing Vault...${NC}"
    
    # Initialize Vault with 5 key shares and 3 key threshold
    INIT_RESPONSE=$(curl -sk \
        --request POST \
        --data '{"secret_shares": 5, "secret_threshold": 3}' \
        ${VAULT_ADDR}/v1/sys/init)
    
    # Save keys securely
    echo "$INIT_RESPONSE" > "$VAULT_KEYS_FILE"
    chmod 600 "$VAULT_KEYS_FILE"
    
    # Extract root token
    ROOT_TOKEN=$(echo "$INIT_RESPONSE" | jq -r .root_token)
    echo "$ROOT_TOKEN" > "$VAULT_TOKEN_FILE"
    chmod 600 "$VAULT_TOKEN_FILE"
    
    echo -e "${RED}CRITICAL: Save the unseal keys and root token securely!${NC}"
    echo -e "${RED}Keys saved to: $VAULT_KEYS_FILE${NC}"
    echo -e "${RED}Root token saved to: $VAULT_TOKEN_FILE${NC}"
    
    # Auto-unseal Vault using first 3 keys
    echo "Unsealing Vault..."
    for i in 0 1 2; do
        KEY=$(echo "$INIT_RESPONSE" | jq -r ".keys[$i]")
        curl -sk \
            --request POST \
            --data "{\"key\": \"$KEY\"}" \
            ${VAULT_ADDR}/v1/sys/unseal
    done
fi

# Login with root token
if [ -f "$VAULT_TOKEN_FILE" ]; then
    ROOT_TOKEN=$(cat "$VAULT_TOKEN_FILE")
else
    echo -e "${RED}Root token file not found. Please provide root token:${NC}"
    read -s ROOT_TOKEN
fi

export VAULT_TOKEN="$ROOT_TOKEN"

# Enable audit logging
echo "Enabling audit logging..."
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{"type": "file", "options": {"file_path": "/vault/logs/audit.log"}}' \
    ${VAULT_ADDR}/v1/sys/audit/file || true

# Enable required secrets engines
echo "Setting up secrets engines..."

# KV v2 for static secrets
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{"type": "kv-v2"}' \
    ${VAULT_ADDR}/v1/sys/mounts/secret || true

# Database secrets engine for dynamic credentials
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{"type": "database"}' \
    ${VAULT_ADDR}/v1/sys/mounts/database || true

# PKI secrets engine for certificates
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{"type": "pki"}' \
    ${VAULT_ADDR}/v1/sys/mounts/pki || true

# Transit engine for encryption as a service
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{"type": "transit"}' \
    ${VAULT_ADDR}/v1/sys/mounts/transit || true

# Configure database connections
echo "Configuring database dynamic secrets..."
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "plugin_name": "postgresql-database-plugin",
        "allowed_roles": ["readonly", "readwrite", "admin"],
        "connection_url": "postgresql://{{username}}:{{password}}@postgres:5432/postgres?sslmode=disable",
        "username": "postgres",
        "password": "MGJD1l97jPhN",
        "max_open_connections": 5,
        "max_idle_connections": 2
    }' \
    ${VAULT_ADDR}/v1/database/config/postgresql

# Create database roles
echo "Creating database roles..."

# Read-only role
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "db_name": "postgresql",
        "creation_statements": ["CREATE ROLE \"{{name}}\" WITH LOGIN PASSWORD '"'"'{{password}}'"'"' VALID UNTIL '"'"'{{expiration}}'"'"' INHERIT; GRANT SELECT ON ALL TABLES IN SCHEMA public TO \"{{name}}\";"],
        "default_ttl": "1h",
        "max_ttl": "24h"
    }' \
    ${VAULT_ADDR}/v1/database/roles/readonly

# Read-write role
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "db_name": "postgresql",
        "creation_statements": ["CREATE ROLE \"{{name}}\" WITH LOGIN PASSWORD '"'"'{{password}}'"'"' VALID UNTIL '"'"'{{expiration}}'"'"' INHERIT; GRANT ALL PRIVILEGES ON DATABASE olgulve_crm TO \"{{name}}\";"],
        "default_ttl": "1h",
        "max_ttl": "24h"
    }' \
    ${VAULT_ADDR}/v1/database/roles/readwrite

# Store critical secrets
echo "Migrating secrets to Vault..."

# JWT/Auth secrets
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "jwt_secret": "vtamJNNjFxmUlHrqWIKrDR+eHbrqO/w5Jw0j7foARWU=",
            "nextauth_secret": "vtamJNNjFxmUlHrqWIKrDR+eHbrqO/w5Jw0j7foARWU=",
            "auth_secret": "vtamJNNjFxmUlHrqWIKrDR+eHbrqO/w5Jw0j7foARWU="
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/auth

# Database credentials
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "postgres_password": "MGJD1l97jPhN",
            "postgres_user": "postgres",
            "postgres_db": "olgulve_crm"
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/database

# Redis credentials
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "redis_password": "MGJD1l97jPhN",
            "redis_host": "redis",
            "redis_port": "6379"
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/redis

# MinIO credentials
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "minio_root_password": "MGJD1l97jPhN",
            "minio_access_key": "minioadmin",
            "minio_secret_key": "MGJD1l97jPhN"
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/minio

# RabbitMQ credentials
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "rabbitmq_user": "admin",
            "rabbitmq_password": "MGJD1l97jPhN",
            "rabbitmq_host": "rabbitmq",
            "rabbitmq_port": "5672"
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/rabbitmq

# Monitoring credentials
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "grafana_admin_password": "MGJD1l97jPhN",
            "haproxy_stats_password": "MGJD1l97jPhN",
            "wazuh_api_password": "MGJD1l97jPhN"
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/monitoring

# GDPR compliance keys
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "data": {
            "gdpr_encryption_key": "changeme-gdpr-encryption-key-32-chars-min",
            "gdpr_api_key": "dev-gdpr-api-key-for-local-development"
        }
    }' \
    ${VAULT_ADDR}/v1/secret/data/gdpr

# Create policies
echo "Creating security policies..."

# Application policy
cat <<EOF > /tmp/app-policy.hcl
# Read access to all secrets needed by applications
path "secret/data/*" {
  capabilities = ["read", "list"]
}

# Read database credentials
path "database/creds/*" {
  capabilities = ["read"]
}

# Encryption/decryption using transit engine
path "transit/encrypt/*" {
  capabilities = ["create", "update"]
}

path "transit/decrypt/*" {
  capabilities = ["create", "update"]
}

# Allow token renewal
path "auth/token/renew-self" {
  capabilities = ["update"]
}
EOF

curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request PUT \
    --data @/tmp/app-policy.hcl \
    ${VAULT_ADDR}/v1/sys/policies/acl/application

# Create AppRole for applications
echo "Setting up AppRole authentication..."
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{"type": "approle"}' \
    ${VAULT_ADDR}/v1/sys/auth/approle || true

# Create role for Node.js applications
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "token_policies": ["application"],
        "token_ttl": "1h",
        "token_max_ttl": "24h"
    }' \
    ${VAULT_ADDR}/v1/auth/approle/role/nodejs-app

# Create role for Python applications
curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    --data '{
        "token_policies": ["application"],
        "token_ttl": "1h",
        "token_max_ttl": "24h"
    }' \
    ${VAULT_ADDR}/v1/auth/approle/role/python-app

# Get role IDs and secret IDs for applications
NODE_ROLE_ID=$(curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    ${VAULT_ADDR}/v1/auth/approle/role/nodejs-app/role-id | jq -r .data.role_id)

NODE_SECRET_ID=$(curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    ${VAULT_ADDR}/v1/auth/approle/role/nodejs-app/secret-id | jq -r .data.secret_id)

PYTHON_ROLE_ID=$(curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    ${VAULT_ADDR}/v1/auth/approle/role/python-app/role-id | jq -r .data.role_id)

PYTHON_SECRET_ID=$(curl -sk \
    --header "X-Vault-Token: $ROOT_TOKEN" \
    --request POST \
    ${VAULT_ADDR}/v1/auth/approle/role/python-app/secret-id | jq -r .data.secret_id)

# Save AppRole credentials
cat <<EOF > /vault/data/app-credentials.json
{
  "nodejs": {
    "role_id": "$NODE_ROLE_ID",
    "secret_id": "$NODE_SECRET_ID"
  },
  "python": {
    "role_id": "$PYTHON_ROLE_ID",
    "secret_id": "$PYTHON_SECRET_ID"
  }
}
EOF
chmod 600 /vault/data/app-credentials.json

echo -e "${GREEN}=== Vault Setup Complete ===${NC}"
echo -e "${YELLOW}IMPORTANT: Application credentials saved to /vault/data/app-credentials.json${NC}"
echo -e "${YELLOW}Use these credentials to authenticate your applications with Vault${NC}"
echo ""
echo -e "${GREEN}Vault UI available at: ${VAULT_ADDR}/ui${NC}"
echo -e "${GREEN}Login with root token from: $VAULT_TOKEN_FILE${NC}"
echo ""
echo -e "${RED}SECURITY REMINDER:${NC}"
echo -e "1. Distribute unseal keys to different trusted parties"
echo -e "2. Store root token securely and rotate it regularly"
echo -e "3. Enable MFA for production use"
echo -e "4. Set up automated backup of Vault data"