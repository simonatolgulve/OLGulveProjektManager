# PostgreSQL Database Security Implementation

This directory contains comprehensive PostgreSQL security hardening configurations for the OLGulve Project Manager system. The implementation provides enterprise-grade database security with encryption, authentication, authorization, and monitoring.

## 🚨 CRITICAL SECURITY NOTICE

**THIS DATABASE CONTAINS SENSITIVE CUSTOMER DATA**

All configurations in this directory implement:
- ✅ SSL/TLS encryption for all connections
- ✅ Row-Level Security (RLS) for multi-tenant data isolation
- ✅ Encrypted backups with GPG
- ✅ Comprehensive audit logging
- ✅ Role-based access control
- ✅ Connection pooling with PgBouncer
- ✅ Database firewall rules
- ✅ Automated security monitoring

## 📁 Directory Structure

```
infrastructure/database-security/
├── postgresql.conf              # PostgreSQL server configuration
├── pg_hba.conf                 # Host-based authentication rules
├── setup-db-security.sql       # Database security setup script
├── pgbouncer.ini               # PgBouncer connection pooling config
├── docker-compose.db-secure.yml # Secure Docker deployment
├── scripts/
│   ├── setup-ssl-certificates.sh   # SSL certificate generation
│   ├── backup-encrypted.sh        # Encrypted backup script
│   └── monitor-certificates.sh    # Certificate monitoring
└── README.md                   # This file
```

## 🔧 Quick Start Deployment

### 1. Prerequisites

Ensure you have the following installed:
- Docker & Docker Compose
- PostgreSQL client tools (psql, pg_dump)
- OpenSSL
- GPG

### 2. Generate SSL Certificates

```bash
cd infrastructure/database-security/scripts
sudo chmod +x setup-ssl-certificates.sh
sudo ./setup-ssl-certificates.sh
```

### 3. Update Environment Variables

Create a `.env` file with the following variables:

```bash
# Database Configuration
POSTGRES_DB=olgulve_db
POSTGRES_USER=postgres
POSTGRES_HOST=postgres
POSTGRES_PORT=5432

# Security Passwords (CHANGE THESE!)
POSTGRES_PASSWORD=your_super_secure_postgres_password
PGBOUNCER_PASSWORD=your_secure_pgbouncer_password
APP_USER_PASSWORD=your_secure_app_password
BACKUP_USER_PASSWORD=your_secure_backup_password
MONITORING_PASSWORD=your_secure_monitoring_password

# SSL Configuration
SSL_CERT_PATH=/etc/ssl/postgresql
SSL_REQUIRED=true

# Connection Limits
MAX_CONNECTIONS=200
POOL_SIZE=20
RESERVE_POOL_SIZE=5
```

### 4. Deploy Secure Database Stack

```bash
# Start the secure database stack
docker-compose -f docker-compose.db-secure.yml up -d

# Check service health
docker-compose -f docker-compose.db-secure.yml ps
```

### 5. Initialize Database Security

```bash
# Connect to the database and run security setup
docker-compose -f docker-compose.db-secure.yml exec postgres psql -U postgres -d olgulve_db -f /docker-entrypoint-initdb.d/01-setup-security.sql
```

### 6. Verify Security Configuration

```bash
# Test SSL connection
psql "host=localhost port=5432 dbname=olgulve_db user=app_user sslmode=require"

# Check RLS policies
docker-compose -f docker-compose.db-secure.yml exec postgres psql -U postgres -d olgulve_db -c "\d+ users"

# View active connections
docker-compose -f docker-compose.db-secure.yml exec postgres psql -U postgres -d olgulve_db -c "SELECT * FROM security_audit.active_connections;"
```

## 🔐 Security Features

### SSL/TLS Encryption

All database connections require SSL/TLS encryption:

- **Cipher Suites**: Strong ciphers only (ECDHE-RSA-AES256-GCM-SHA384, etc.)
- **Protocol Version**: TLS 1.2 minimum, TLS 1.3 preferred
- **Client Certificates**: Required for production connections
- **Certificate Authority**: Self-signed CA for internal use

### Row-Level Security (RLS)

Multi-tenant data isolation implemented on sensitive tables:

- **Users**: Can only access their own data or admin-accessible data
- **Projects**: Project owners and admins only
- **Financial Data**: Project-based access with admin override
- **Audit Logs**: Admin and compliance officers only

### User Roles and Permissions

Principle of least privilege implemented:

| Role | Purpose | Permissions |
|------|---------|------------|
| `app_user` | Main application | CRUD on business tables |
| `app_readonly` | Reporting/Analytics | SELECT only |
| `backup_user` | Backup operations | Database backup permissions |
| `monitoring_user` | Health checks | Connection and stats access |
| `audit_reader` | Compliance | Audit log read access |
| `emergency_admin` | Break-glass access | Full access (logged) |

### Database Firewall (pg_hba.conf)

- **SSL Required**: All non-local connections must use SSL
- **IP Restrictions**: Connections limited to internal networks
- **Authentication**: SCRAM-SHA-256 with client certificates
- **Explicit Deny**: Default deny-all policy

### Connection Pooling

PgBouncer provides secure connection management:

- **Pool Mode**: Transaction-level pooling
- **SSL Termination**: End-to-end encryption
- **Connection Limits**: Prevents connection exhaustion
- **Health Checks**: Automatic connection validation

### Audit Logging

Comprehensive audit trail for compliance:

- **Event Types**: Authentication, authorization, data changes
- **Sensitive Operations**: Financial data access logged
- **Threat Detection**: Anomaly detection for suspicious activity
- **Retention**: 7+ years for compliance requirements

## 🔧 Configuration Details

### PostgreSQL Configuration

Key security settings in `postgresql.conf`:

```ini
# SSL/TLS
ssl = on
ssl_ciphers = 'ECDHE-RSA-AES256-GCM-SHA384:...'
ssl_min_protocol_version = 'TLSv1.2'

# Security
row_security = on
password_encryption = scram-sha-256
log_connections = on
log_disconnections = on
log_statement = 'ddl'

# Performance with security
shared_buffers = 256MB
effective_cache_size = 1GB
max_connections = 200
```

### Host-Based Authentication

Security rules in `pg_hba.conf`:

```
# SSL required for all remote connections
hostssl olgulve_db  app_user     10.0.0.0/8      scram-sha-256 clientcert=verify-ca
hostssl olgulve_db  app_readonly 172.16.0.0/12   scram-sha-256 clientcert=verify-ca

# Deny all non-SSL connections
hostnossl all       all          0.0.0.0/0       reject
```

### Row-Level Security Policies

Example RLS policy for multi-tenant isolation:

```sql
-- Users can only see their own data or admin-accessible data
CREATE POLICY users_self_access ON users
    FOR ALL
    TO app_users
    USING (id = security_audit.current_user_id() OR security_audit.is_admin());

-- Projects restricted to owners and admins
CREATE POLICY projects_owner_access ON projects
    FOR ALL
    TO app_users
    USING ("userId" = security_audit.current_user_id() OR security_audit.is_admin());
```

## 🔄 Backup and Recovery

### Encrypted Backups

The system includes automated encrypted backups:

```bash
# Manual backup
./scripts/backup-encrypted.sh -d olgulve_db -u backup_user -o /backups

# Automated backup (configured in Docker Compose)
# - Daily backups at 2 AM
# - 30-day retention
# - GPG encryption with AES256
# - Integrity verification
```

### Backup Verification

```bash
# Verify backup integrity
gpg --decrypt /backups/olgulve_db_20231201_020000_encrypted.tar.gz.enc | tar -tzf -

# Test restore (to test database)
./scripts/restore-encrypted.sh -f backup_file.tar.gz.enc -d olgulve_test
```

## 📊 Monitoring and Alerting

### Security Monitoring

Built-in security monitoring views:

```sql
-- Failed authentication attempts
SELECT * FROM security_audit.failed_connections;

-- Sensitive data access
SELECT * FROM security_audit.sensitive_data_access;

-- Daily security check
SELECT security_audit.daily_security_check();
```

### Certificate Monitoring

Automated certificate expiry monitoring:

```bash
# Check certificate status
./scripts/monitor-certificates.sh

# Certificate expiry alerts sent 30 days before expiration
```

### Performance Monitoring

PostgreSQL and PgBouncer metrics exported to Prometheus:

- Connection pool utilization
- Query performance statistics
- SSL connection status
- Authentication success/failure rates

## 🚨 Incident Response

### Security Breach Response

1. **Immediate Actions**:
   ```bash
   # Revoke compromised certificates
   openssl ca -revoke /etc/ssl/postgresql/certs/compromised.crt
   
   # Update CRL
   openssl ca -gencrl -out /etc/ssl/postgresql/certs/server.crl
   
   # Force password reset
   ALTER USER compromised_user PASSWORD 'new_secure_password';
   ```

2. **Forensic Analysis**:
   ```sql
   -- Check audit logs for suspicious activity
   SELECT * FROM audit_log 
   WHERE "userId" = 'suspected_user_id' 
     AND timestamp >= NOW() - INTERVAL '24 hours'
   ORDER BY timestamp DESC;
   ```

3. **Recovery Steps**:
   - Restore from encrypted backup
   - Regenerate SSL certificates
   - Update all passwords
   - Review and update security policies

### Performance Issues

1. **Connection Pool Exhaustion**:
   ```bash
   # Check PgBouncer status
   docker-compose exec pgbouncer psql -p 6432 -d pgbouncer -c "SHOW POOLS;"
   
   # Increase pool size temporarily
   docker-compose exec pgbouncer psql -p 6432 -d pgbouncer -c "SET default_pool_size=30;"
   ```

2. **SSL Performance**:
   ```sql
   -- Check SSL connection overhead
   SELECT * FROM pg_stat_ssl;
   
   -- Monitor cipher usage
   SELECT ssl_cipher, count(*) FROM pg_stat_ssl GROUP BY ssl_cipher;
   ```

## 📚 Additional Resources

### Documentation

- [PostgreSQL Security Guide](https://www.postgresql.org/docs/current/security.html)
- [Row Level Security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [PgBouncer Documentation](https://www.pgbouncer.org/usage.html)

### Security Tools

- [pgAudit](https://github.com/pgaudit/pgaudit) - Enhanced audit logging
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html) - Query statistics
- [PostgREST](https://postgrest.org/) - Secure REST API

### Compliance

This configuration helps meet requirements for:
- GDPR (General Data Protection Regulation)
- SOX (Sarbanes-Oxley Act)
- PCI DSS (Payment Card Industry Data Security Standard)
- ISO 27001 (Information Security Management)

## 🆘 Support and Troubleshooting

### Common Issues

1. **SSL Connection Failures**:
   ```bash
   # Check certificate validity
   openssl x509 -in /etc/ssl/postgresql/certs/server.crt -noout -dates
   
   # Verify certificate chain
   openssl verify -CAfile /etc/ssl/postgresql/certs/ca.crt /etc/ssl/postgresql/certs/server.crt
   ```

2. **RLS Policy Conflicts**:
   ```sql
   -- Debug RLS policies
   SET row_security = off;  -- Temporarily disable for debugging
   SELECT * FROM users WHERE id = 'specific_user_id';
   SET row_security = on;
   ```

3. **Connection Pool Issues**:
   ```bash
   # Reset PgBouncer
   docker-compose restart pgbouncer
   
   # Check pool status
   docker-compose exec pgbouncer psql -p 6432 -d pgbouncer -c "SHOW STATS;"
   ```

### Getting Help

For issues with this security implementation:

1. Check the audit logs first
2. Review PostgreSQL and PgBouncer logs
3. Verify certificate validity
4. Test with minimal permissions
5. Contact the security team if needed

---

**⚠️ SECURITY REMINDER**: Always test security changes in a development environment first. Keep audit logs for compliance requirements. Regularly review and update security policies.

**Last Updated**: 2025-08-26  
**Version**: 1.0.0  
**Maintainer**: OLGulve Security Team