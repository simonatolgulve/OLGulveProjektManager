# Vault Server Configuration
ui = true
disable_mlock = true
disable_cache = false
log_level = "info"

# Storage backend - using integrated Raft storage
storage "raft" {
  path = "/vault/data"
  node_id = "vault_1"
  
  retry_join {
    leader_api_addr = "https://vault.olgulve.local:8200"
  }
}

# HTTPS listener with TLS
listener "tcp" {
  address       = "0.0.0.0:8200"
  tls_cert_file = "/vault/certs/vault.crt"
  tls_key_file  = "/vault/certs/vault.key"
  tls_min_version = "tls12"
  
  # Security headers
  custom_response_headers {
    "Strict-Transport-Security" = ["max-age=31536000; includeSubDomains"]
    "X-Frame-Options" = ["DENY"]
    "X-Content-Type-Options" = ["nosniff"]
    "X-XSS-Protection" = ["1; mode=block"]
    "Content-Security-Policy" = ["default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline';"]
  }
}

# Enable telemetry
telemetry {
  prometheus_retention_time = "30s"
  disable_hostname = true
}

# API and cluster addresses
api_addr = "https://vault.olgulve.local:8200"
cluster_addr = "https://vault.olgulve.local:8201"

# Enable seal wrapping for extra security
seal_wrap = true

# Max lease TTL
max_lease_ttl = "768h"
default_lease_ttl = "768h"

# Enable audit logging
audit {
  enabled = true
}