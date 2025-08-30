# SSL/TLS Certificate Management for OLGulve Project Manager

This directory contains comprehensive SSL/TLS certificate management tools for the OLGulve Project Manager deployment, supporting both development (self-signed) and production (Let's Encrypt) certificates.

## 📁 Directory Structure

```
ssl/
├── README.md                    # This documentation
├── ssl-manager.sh              # Main SSL management script
├── generate-certs.sh           # Self-signed certificate generation
├── setup-letsencrypt.sh        # Let's Encrypt production setup
├── setup-staging.sh            # Staging environment setup
├── renew-certificates.sh       # Auto-renewal script (generated)
├── check-expiry.sh            # Certificate monitoring (generated)
├── certs/                      # Certificate files (public)
│   ├── cert.pem               # Main certificate
│   ├── app.olgulve.no.pem     # App domain certificate
│   ├── api.olgulve.no.pem     # API domain certificate
│   └── dhparam.pem            # DH parameters
└── private/                    # Private keys (secure, 700 permissions)
    ├── key.pem                # Main private key
    ├── app.olgulve.no.key     # App domain private key
    └── api.olgulve.no.key     # API domain private key
```

## 🚀 Quick Start

### Development Environment

For local development with self-signed certificates:

```bash
# Initialize development SSL
./ssl/ssl-manager.sh init --environment development

# Or directly generate dev certificates
./ssl/ssl-manager.sh dev
```

### Staging Environment

For staging with Let's Encrypt staging certificates:

```bash
# Setup staging environment
./ssl/ssl-manager.sh staging --email admin@olgulve.no

# Or use the dedicated staging script
./ssl/setup-staging.sh --email admin@olgulve.no
```

### Production Environment

For production with Let's Encrypt certificates:

```bash
# IMPORTANT: Ensure DNS records point to your server first!

# Initialize production SSL
./ssl/ssl-manager.sh production \
  --domains app.olgulve.no,api.olgulve.no \
  --email admin@olgulve.no

# Or use the Let's Encrypt script directly
./ssl/setup-letsencrypt.sh \
  --domains app.olgulve.no,api.olgulve.no \
  --email admin@olgulve.no
```

## 🔧 SSL Manager Commands

The `ssl-manager.sh` script is the main tool for SSL management:

| Command | Description | Example |
|---------|-------------|---------|
| `init` | First-time setup for any environment | `./ssl-manager.sh init --environment production` |
| `dev` | Generate self-signed certificates for development | `./ssl-manager.sh dev` |
| `staging` | Setup staging environment with LE staging | `./ssl-manager.sh staging --email admin@olgulve.no` |
| `production` | Setup production environment with LE | `./ssl-manager.sh production --email admin@olgulve.no` |
| `renew` | Renew existing certificates | `./ssl-manager.sh renew` |
| `test` | Test SSL configuration | `./ssl-manager.sh test` |
| `info` | Show certificate information | `./ssl-manager.sh info` |
| `backup` | Create certificate backup | `./ssl-manager.sh backup` |
| `monitor` | Setup certificate monitoring | `./ssl-manager.sh monitor` |
| `restart` | Restart SSL-dependent services | `./ssl-manager.sh restart` |

## 🔐 Security Features

### SSL/TLS Security Best Practices

The configuration implements industry-standard security practices:

- **TLS 1.2 and TLS 1.3** only (older protocols disabled)
- **Modern cipher suites** with forward secrecy
- **OCSP stapling** for enhanced certificate validation
- **HSTS headers** with preload directive
- **Security headers** (X-Frame-Options, CSP, etc.)
- **DH parameters** for enhanced key exchange security

### Rate Limiting and DDoS Protection

- **Rate limiting** by IP address for different endpoint types
- **Connection limiting** per IP and per server
- **Request size limits** and timeouts
- **Geographic blocking** support (optional)

### Certificate Security

- **Private keys** stored with restrictive permissions (600)
- **Automatic certificate rotation** with zero downtime
- **Certificate backup** before renewal
- **Expiration monitoring** with alerts

## 🌍 Environment Configuration

### Environment Variables

Configure your deployment using these environment variables:

```bash
# Domain Configuration
DOMAINS="app.olgulve.no,api.olgulve.no"
STAGING_DOMAINS="staging.olgulve.no,staging-api.olgulve.no"
EMAIL="admin@olgulve.no"

# SSL Configuration
SSL_ENABLED="true"
SSL_CERT_PATH="/etc/nginx/ssl/certs"
SSL_KEY_PATH="/etc/nginx/ssl/private"

# CORS Configuration
CORS_ORIGIN="https://app.olgulve.no"

# Let's Encrypt Configuration
LETSENCRYPT_STAGING="false"  # Set to "true" for staging
ACME_CHALLENGE_PATH="/var/www/certbot"
```

### Docker Configuration

The SSL setup integrates seamlessly with Docker:

```yaml
# Production docker-compose.yml snippet
services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./ssl/certs:/etc/nginx/ssl/certs:ro
      - ./ssl/private:/etc/nginx/ssl/private:ro
      - /var/www/certbot:/var/www/certbot:ro
    environment:
      - SSL_CERT_PATH=/etc/nginx/ssl/certs
      - SSL_KEY_PATH=/etc/nginx/ssl/private
      - CORS_ORIGIN=https://app.olgulve.no
  
  certbot:
    image: certbot/certbot:latest
    volumes:
      - /etc/letsencrypt:/etc/letsencrypt:rw
      - /var/www/certbot:/var/www/certbot:rw
      - ./ssl:/ssl:rw
```

## 🔄 Certificate Renewal

### Automatic Renewal

Certificates are automatically renewed using:

1. **Cron job** runs daily at 2 AM
2. **Certbot renewal** with webroot authentication
3. **Certificate copying** to project directories
4. **Service reload** without downtime

### Manual Renewal

```bash
# Test renewal (dry run)
./ssl/ssl-manager.sh test

# Perform actual renewal
./ssl/ssl-manager.sh renew

# Check certificate status
./ssl/ssl-manager.sh info
```

### Monitoring

Certificate expiration is monitored automatically:

```bash
# Setup monitoring
./ssl/ssl-manager.sh monitor

# Manual expiry check
./ssl/check-expiry.sh
```

## 🔍 Troubleshooting

### Common Issues

#### 1. Certificate Validation Failed

```bash
# Check DNS records
dig +short app.olgulve.no
dig +short api.olgulve.no

# Test ACME challenge access
curl -I http://app.olgulve.no/.well-known/acme-challenge/test

# Check nginx configuration
./ssl/ssl-manager.sh test
```

#### 2. Certificate Renewal Failed

```bash
# Check certbot logs
sudo tail -f /var/log/letsencrypt/letsencrypt.log

# Test renewal process
sudo certbot renew --dry-run

# Manual certificate request
./ssl/setup-letsencrypt.sh --domains app.olgulve.no,api.olgulve.no --email admin@olgulve.no
```

#### 3. NGINX SSL Configuration Issues

```bash
# Test nginx config
docker run --rm \
  -v $(pwd)/nginx/nginx.conf:/etc/nginx/nginx.conf:ro \
  -v $(pwd)/nginx/conf.d:/etc/nginx/conf.d:ro \
  nginx:alpine nginx -t

# Check SSL certificate
openssl x509 -in ssl/certs/cert.pem -text -noout
```

### Debug Mode

Enable verbose logging:

```bash
# Set debug mode
export DEBUG=1

# Run with verbose output
./ssl/ssl-manager.sh production --email admin@olgulve.no
```

## 📊 SSL Testing and Validation

### Online SSL Testing

Test your SSL configuration with these tools:

1. **SSL Labs**: https://www.ssllabs.com/ssltest/
2. **Mozilla Observatory**: https://observatory.mozilla.org/
3. **Security Headers**: https://securityheaders.com/

### Command Line Testing

```bash
# Test SSL connection
openssl s_client -connect app.olgulve.no:443 -servername app.olgulve.no

# Check certificate chain
openssl s_client -connect app.olgulve.no:443 -showcerts

# Test HSTS headers
curl -I https://app.olgulve.no

# Verify OCSP stapling
openssl s_client -connect app.olgulve.no:443 -status
```

## 🔧 Advanced Configuration

### Custom SSL Configuration

Modify `nginx/conf.d/ssl-security.conf` for custom settings:

```nginx
# Custom cipher suites
ssl_ciphers 'ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256';

# Custom security headers
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline';" always;

# Custom rate limiting
limit_req_zone $binary_remote_addr zone=custom:10m rate=5r/s;
```

### Multi-Domain Certificates

Configure certificates for multiple domains:

```bash
# Generate certificate for multiple domains
./ssl/ssl-manager.sh production \
  --domains "app.olgulve.no,api.olgulve.no,cdn.olgulve.no" \
  --email admin@olgulve.no
```

### ECC Certificates

Generate ECC certificates for better performance:

```bash
# Generate ECC certificates
./ssl/generate-certs.sh --domain app.olgulve.no --ecc
```

## 📝 Maintenance

### Regular Maintenance Tasks

1. **Certificate Monitoring**: Check expiration dates monthly
2. **Security Updates**: Update nginx and OpenSSL regularly
3. **Configuration Review**: Review security headers quarterly
4. **Backup Verification**: Test certificate backups monthly
5. **Renewal Testing**: Test renewal process quarterly

### Backup and Recovery

```bash
# Create backup
./ssl/ssl-manager.sh backup

# List backups
ls -la ssl/backup/

# Restore from backup (manual process)
# 1. Stop services
# 2. Replace certificate files
# 3. Restart services
```

## 📚 Additional Resources

- [Let's Encrypt Documentation](https://letsencrypt.org/docs/)
- [NGINX SSL Termination](https://docs.nginx.com/nginx/admin-guide/security-controls/terminating-ssl-http/)
- [Mozilla SSL Configuration Generator](https://ssl-config.mozilla.org/)
- [OpenSSL Cookbook](https://www.feistyduck.com/library/openssl-cookbook/)

## 🐛 Support

For SSL-related issues:

1. Check the troubleshooting section above
2. Review nginx error logs: `/var/log/nginx/error.log`
3. Check Let's Encrypt logs: `/var/log/letsencrypt/`
4. Test configuration: `./ssl/ssl-manager.sh test`

## 🔄 Updates and Maintenance

Keep the SSL configuration updated:

```bash
# Update SSL manager (pull latest version)
git pull origin main

# Test updated configuration
./ssl/ssl-manager.sh test

# Update certificates if needed
./ssl/ssl-manager.sh renew
```