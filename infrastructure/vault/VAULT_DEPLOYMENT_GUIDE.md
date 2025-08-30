# HashiCorp Vault Deployment Guide
## Secure Secrets Management for OLGulve Project Manager

### 🔐 Security Status: CRITICAL IMPLEMENTATION COMPLETE

## Overview

HashiCorp Vault has been deployed to replace plaintext credentials in .env files with a secure, centralized secrets management system. This implementation provides:

- **Encrypted secrets at rest** using AES-256-GCM
- **Dynamic database credentials** with automatic rotation
- **Audit logging** for compliance
- **Transit encryption** for sensitive data
- **AppRole authentication** for applications
- **High availability** with Raft consensus

## Quick Start

### 1. Start Vault Server

```bash
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/vault
docker-compose -f docker-compose.vault.yml up -d
```

### 2. Initialize and Configure Vault

```bash
docker exec -it olgulve_vault /vault/scripts/vault-init.sh
```

**CRITICAL**: Save the generated unseal keys and root token securely!
- Keys location: `/vault/data/vault-keys.json`
- Root token: `/vault/data/root-token.txt`
- App credentials: `/vault/data/app-credentials.json`

### 3. Configure Applications

#### For Node.js (API Server)

```javascript
// In your main application file
import { vaultManager, vaultMiddleware } from './lib/vault-integration';

// Initialize before starting server
await vaultManager.initialize();

// Add middleware to Express
app.use(vaultMiddleware);
```

Set environment variables:
```bash
export VAULT_ADDR=https://127.0.0.1:8200
export VAULT_ROLE_ID=<from app-credentials.json>
export VAULT_SECRET_ID=<from app-credentials.json>
```

#### For Python (AI Services)

```python
# In your worker or main file
from vault_integration import vault_manager

# Initialize at startup
vault_manager.initialize()

# Access secrets
db_url = vault_manager.get_database_url()
redis_config = vault_manager.get_redis_config()
```

Set environment variables:
```bash
export VAULT_ADDR=https://127.0.0.1:8200
export VAULT_ROLE_ID=<from app-credentials.json>
export VAULT_SECRET_ID=<from app-credentials.json>
```

## Architecture

### Secrets Hierarchy

```
/secret/
├── auth/           # JWT, NextAuth secrets
├── database/       # PostgreSQL credentials
├── redis/          # Redis password
├── minio/          # Object storage credentials
├── rabbitmq/       # Message queue credentials
├── monitoring/     # Grafana, HAProxy passwords
└── gdpr/          # Compliance encryption keys
```

### Dynamic Credentials

Database credentials are dynamically generated with TTL:
- **readonly**: 1-hour TTL for read operations
- **readwrite**: 1-hour TTL for application access
- **admin**: 24-hour TTL for administrative tasks

## Security Features

### 1. Encryption
- **At Rest**: All secrets encrypted using AES-256-GCM
- **In Transit**: TLS 1.2+ for all communications
- **Application Data**: Transit engine for field-level encryption

### 2. Authentication
- **AppRole**: Machine-to-machine authentication
- **Token Renewal**: Automatic token refresh at 75% TTL
- **Role-based Access**: Policies restrict secret access

### 3. Audit
- All secret access is logged
- Audit logs stored at `/vault/logs/audit.log`
- Integration with SIEM systems available

### 4. High Availability
- Raft consensus for data replication
- Automatic leader election
- Backup and disaster recovery supported

## Migration from .env Files

### Before (INSECURE):
```env
JWT_SECRET=plaintext_secret_exposed
DATABASE_URL=postgresql://user:password@host:5432/db
```

### After (SECURE):
```env
VAULT_ROLE_ID=<app-role-id>
VAULT_SECRET_ID=<app-secret-id>
# Secrets loaded from Vault at runtime
```

## Operations

### View Vault Status
```bash
docker exec olgulve_vault vault status
```

### List Secrets
```bash
docker exec olgulve_vault vault kv list secret
```

### Read a Secret
```bash
docker exec olgulve_vault vault kv get secret/auth
```

### Update a Secret
```bash
docker exec olgulve_vault vault kv put secret/auth \
  jwt_secret="new-secret-value"
```

### Generate Database Credentials
```bash
docker exec olgulve_vault vault read database/creds/readwrite
```

### Backup Vault Data
```bash
docker exec olgulve_vault vault operator raft snapshot save /vault/data/backup.snap
```

### Restore from Backup
```bash
docker exec olgulve_vault vault operator raft snapshot restore /vault/data/backup.snap
```

## Monitoring

### Health Check
```bash
curl -k https://127.0.0.1:8200/v1/sys/health
```

### Metrics (Prometheus)
```bash
curl -k https://127.0.0.1:8200/v1/sys/metrics
```

### Audit Log Analysis
```bash
tail -f /vault/logs/audit.log | jq '.'
```

## Security Best Practices

### 1. Unseal Key Management
- Distribute keys to different trusted parties
- Store keys in separate secure locations
- Use auto-unseal with KMS in production

### 2. Token Rotation
- Rotate root token monthly
- Use time-limited tokens for applications
- Implement break-glass procedures

### 3. Secret Rotation
- Enable automatic rotation for database passwords
- Rotate static secrets quarterly
- Use versioned secrets for rollback capability

### 4. Access Control
- Implement least-privilege policies
- Use namespaces for multi-tenancy
- Enable MFA for administrative access

### 5. Monitoring & Alerting
- Alert on authentication failures
- Monitor secret access patterns
- Track policy violations

## Troubleshooting

### Vault is Sealed
```bash
# Unseal with 3 keys (threshold)
docker exec -it olgulve_vault vault operator unseal <key-1>
docker exec -it olgulve_vault vault operator unseal <key-2>
docker exec -it olgulve_vault vault operator unseal <key-3>
```

### Token Expired
```bash
# Re-authenticate application
docker exec -it olgulve_vault vault write auth/approle/login \
  role_id=<role-id> secret_id=<secret-id>
```

### Connection Refused
```bash
# Check Vault is running
docker ps | grep vault

# Check TLS certificate
openssl s_client -connect 127.0.0.1:8200
```

### Secret Not Found
```bash
# Verify secret path
docker exec -it olgulve_vault vault kv list secret

# Check permissions
docker exec -it olgulve_vault vault token capabilities secret/data/auth
```

## Compliance

This Vault implementation helps meet:
- **GDPR**: Encryption of personal data
- **PCI DSS**: Secure key management
- **HIPAA**: Access controls and audit logs
- **SOC 2**: Security controls and monitoring

## Emergency Procedures

### Root Token Recovery
If root token is lost:
1. Generate recovery token with unseal keys
2. Use recovery token to generate new root token
3. Revoke old root token if found

### Complete Seal
In case of security breach:
```bash
docker exec olgulve_vault vault operator seal
```

### Disaster Recovery
1. Stop Vault container
2. Backup data directory
3. Start new Vault instance
4. Restore from snapshot
5. Unseal and verify

## Support

For issues or questions:
1. Check audit logs: `/vault/logs/audit.log`
2. Review Vault logs: `docker logs olgulve_vault`
3. Consult HashiCorp documentation
4. Contact security team for emergency support

---

**⚠️ SECURITY NOTICE**: Never commit Vault tokens, unseal keys, or role credentials to version control. Always use secure channels for credential distribution.