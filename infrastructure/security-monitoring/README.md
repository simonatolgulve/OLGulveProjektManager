# Security Monitoring System for OLGulve Project Manager

## Overview

This comprehensive security monitoring system provides real-time threat detection, automated response, and continuous security assessment for the OLGulve Project Manager application. 

## Features

### 1. Wazuh SIEM
- **File Integrity Monitoring (FIM)**: Monitors critical files and directories for unauthorized changes
- **Intrusion Detection System (IDS)**: Detects malicious activities and attack patterns
- **Vulnerability Detection**: Identifies CVEs and security vulnerabilities in installed packages
- **Security Configuration Assessment**: Checks compliance with CIS benchmarks
- **Log Analysis**: Centralized collection and analysis of all system and application logs
- **Rootkit Detection**: Identifies hidden malware and rootkits

### 2. Fail2Ban
- **Automatic IP Blocking**: Bans IPs showing malicious behavior
- **Attack-Specific Rules**: Custom filters for SQL injection, XSS, brute force, etc.
- **Progressive Banning**: Increasing ban duration for repeat offenders
- **Whitelist Management**: Protects legitimate local networks

### 3. Real-time Attack Detection
- **Pattern Matching**: Detects common attack patterns in real-time
- **Behavioral Analysis**: Identifies anomalies in user and system behavior
- **Machine Learning**: Adaptive detection of new attack vectors
- **Automated Response**: Immediate action on detected threats

### 4. Security Dashboards
- **Real-time Metrics**: Live security status and threat indicators
- **Attack Visualization**: Geographic and temporal attack patterns
- **Alert Management**: Prioritized security incidents
- **Compliance Reporting**: Security posture and compliance status

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Applications                         │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌──────────┐  │
│  │   API   │  │   Web   │  │   AI    │  │  Docker  │  │
│  │ Service │  │   App   │  │Services │  │Containers│  │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬─────┘  │
└───────┼────────────┼────────────┼────────────┼────────┘
        │            │            │            │
        └────────────┴────────────┴────────────┘
                         │
                    ┌────▼────┐
                    │Filebeat │◄──── Log Collection
                    └────┬────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
   ┌────▼────┐     ┌────▼────┐     ┌────▼────┐
   │  Wazuh  │     │ Wazuh   │     │ Attack  │
   │ Manager │◄────│ Indexer │     │Detector │
   └────┬────┘     └────┬────┘     └────┬────┘
        │               │                │
        │         ┌─────▼────┐          │
        │         │  Wazuh   │          │
        │         │Dashboard │          │
        │         └──────────┘          │
        │                                │
   ┌────▼──────────────────────────────▼────┐
   │            Response Engine              │
   │  ┌─────────┐  ┌─────────┐  ┌────────┐ │
   │  │Fail2Ban │  │iptables│  │  Alert  │ │
   │  └─────────┘  └─────────┘  │Manager │ │
   │                             └────────┘ │
   └─────────────────────────────────────────┘
```

## Quick Start

### Prerequisites
- Docker and Docker Compose
- Python 3.8+
- Redis
- 8GB RAM minimum
- 50GB disk space

### Installation

1. **Deploy the security monitoring stack:**
```bash
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/security-monitoring
./deploy-security-monitoring.sh
```

2. **Verify deployment:**
```bash
docker-compose -f docker-compose.wazuh.yml ps
```

3. **Access dashboards:**
- Wazuh Dashboard: https://localhost:5601
- Security Dashboard: Open `dashboards/security-dashboard.html` in browser
- AlertManager: http://localhost:9093

### Configuration

1. **Update environment variables:**
Edit `.env` file with your actual credentials and webhook URLs.

2. **Configure alert recipients:**
Edit `alerts/webhook-config.yml` to set email addresses and webhook endpoints.

3. **Customize detection rules:**
- Wazuh rules: `wazuh/rules/olgulve_security_rules.xml`
- Fail2Ban filters: `fail2ban/filter.d/`

## Security Monitoring Coverage

### Attack Detection
- **SQL Injection**: Pattern matching and behavior analysis
- **XSS (Cross-Site Scripting)**: Script tag and JavaScript detection
- **Command Injection**: Shell command pattern detection
- **Path Traversal**: Directory traversal attempt detection
- **CSRF**: Token validation monitoring
- **Brute Force**: Failed authentication tracking
- **DDoS**: Request rate monitoring
- **Session Hijacking**: IP and User-Agent validation
- **File Upload**: Malicious file detection
- **Privilege Escalation**: Permission change monitoring

### Compliance Monitoring
- **GDPR**: Personal data access tracking
- **PCI DSS**: Payment card data protection
- **OWASP Top 10**: Web application security
- **CIS Benchmarks**: System hardening compliance

## Alert Severity Levels

| Level | Description | Response Time | Actions |
|-------|-------------|--------------|---------|
| **Critical** | Active exploitation or data breach | Immediate | Block IP, Page on-call, Incident response |
| **High** | Attack attempt or vulnerability | < 15 min | Block IP temporarily, Email security team |
| **Medium** | Suspicious activity | < 1 hour | Rate limit, Log for analysis |
| **Low** | Anomaly or policy violation | < 24 hours | Monitor, Update rules if needed |
| **Info** | Normal security events | N/A | Log only |

## Automated Responses

### Critical Severity
1. Immediate IP blocking via iptables
2. Add to permanent ban list
3. Trigger incident response playbook
4. Send alerts to all channels
5. Capture forensic data
6. Isolate affected services

### High Severity
1. Temporary IP ban (1-24 hours)
2. Enable strict WAF rules
3. Alert security team
4. Increase logging verbosity
5. Monitor for escalation

### Medium Severity
1. Rate limiting applied
2. CAPTCHA enforcement
3. Log suspicious activity
4. Update threat intelligence

## Monitoring Commands

### View Real-time Logs
```bash
# All security events
docker-compose -f docker-compose.wazuh.yml logs -f

# Wazuh manager logs
docker logs -f security-monitoring_wazuh-manager_1

# Attack detector logs
tail -f /var/log/attack-detector.log

# Fail2Ban logs
docker logs -f security-monitoring_fail2ban_1
```

### Check Security Status
```bash
# View blocked IPs
docker exec security-monitoring_fail2ban_1 fail2ban-client status

# Check Wazuh agent status
docker exec security-monitoring_wazuh-manager_1 /var/ossec/bin/agent_control -l

# View attack statistics
redis-cli HGETALL attack_stats
```

### Manual Actions
```bash
# Block an IP manually
docker exec security-monitoring_fail2ban_1 fail2ban-client set olgulve-critical banip 192.168.1.100

# Unblock an IP
docker exec security-monitoring_fail2ban_1 fail2ban-client set olgulve-critical unbanip 192.168.1.100

# Trigger security scan
docker exec security-monitoring_wazuh-manager_1 /var/ossec/bin/wazuh-control restart
```

## Maintenance

### Daily Tasks
- Review security dashboard
- Check critical alerts
- Verify all services running

### Weekly Tasks
- Review attack patterns
- Update threat intelligence
- Test incident response

### Monthly Tasks
- Update security rules
- Review compliance status
- Security report generation
- Update software versions

## Troubleshooting

### Service Won't Start
```bash
# Check logs
docker-compose -f docker-compose.wazuh.yml logs [service-name]

# Restart service
docker-compose -f docker-compose.wazuh.yml restart [service-name]

# Check disk space
df -h

# Check memory
free -h
```

### High False Positive Rate
1. Review detection rules
2. Adjust thresholds in rules files
3. Update whitelists
4. Fine-tune patterns

### Performance Issues
1. Increase memory allocation
2. Optimize log rotation
3. Reduce retention period
4. Scale horizontally

## Security Best Practices

1. **Regular Updates**: Keep all components updated
2. **Strong Passwords**: Use complex passwords in `.env`
3. **Network Segmentation**: Isolate monitoring network
4. **Backup Configuration**: Regular backup of rules and config
5. **Access Control**: Limit dashboard access
6. **Audit Logs**: Monitor access to security systems
7. **Incident Response**: Regular drills and playbook updates

## Integration Points

### Application Integration
```javascript
// Send security events to monitoring
const securityEvent = {
  type: 'auth_failure',
  source_ip: req.ip,
  user: username,
  timestamp: new Date().toISOString()
};
redis.lpush('log_queue', JSON.stringify(securityEvent));
```

### Webhook Integration
Configure webhooks in your application to receive security alerts:
```
POST /api/security/webhook
{
  "alert_type": "sql_injection",
  "severity": "critical",
  "source_ip": "192.168.1.100",
  "action": "blocked",
  "details": "..."
}
```

## Support

For issues or questions:
1. Check logs in `/var/log/`
2. Review this documentation
3. Check Wazuh documentation: https://documentation.wazuh.com/
4. Contact security team: security@olgulve.dk

## License

This security monitoring system is configured specifically for OLGulve Project Manager.
Components used are subject to their respective licenses:
- Wazuh: GPLv2
- Fail2Ban: GPLv2
- Elasticsearch: Elastic License