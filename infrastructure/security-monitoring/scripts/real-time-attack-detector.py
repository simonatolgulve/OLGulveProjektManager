#!/usr/bin/env python3
"""
Real-time Attack Detection System for OLGulve Project Manager
Monitors logs and events in real-time to detect and respond to attacks
"""

import json
import re
import time
import logging
import asyncio
import websocket
from datetime import datetime, timedelta
from collections import defaultdict, deque
from typing import Dict, List, Set, Tuple, Optional
import redis
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

# Configuration
REDIS_HOST = 'localhost'
REDIS_PORT = 6379
WAZUH_API_URL = 'http://localhost:55000'
FAIL2BAN_SOCKET = '/var/run/fail2ban/fail2ban.sock'
ALERT_EMAIL = 'security@olgulve.dk'
SMTP_SERVER = 'smtp.gmail.com'
SMTP_PORT = 587

# Attack patterns
ATTACK_PATTERNS = {
    'sql_injection': [
        r"(?i)(union.*select|select.*from.*where|drop\s+table|update.*set|delete\s+from|insert\s+into)",
        r"(?i)(or\s+1\s*=\s*1|or\s+'1'\s*=\s*'1'|;\s*drop|xp_cmdshell|exec\(|waitfor\s+delay)",
        r"(?i)(benchmark\(|sleep\(|pg_sleep|mysql\.)",
        r"(?i)(information_schema|sysobjects|syscolumns|sys\.)",
    ],
    'xss': [
        r"<script[^>]*>.*?</script>",
        r"(?i)(javascript:|onerror=|onclick=|onload=|onmouseover=)",
        r"(?i)(<iframe|<embed|<object|<applet|<meta)",
        r"(?i)(document\.cookie|window\.location|eval\(|alert\()",
        r"(?i)(data:text/html|vbscript:|livescript:)",
    ],
    'path_traversal': [
        r"(?i)(\.\.\/|\.\.\\\\|%2e%2e%2f|%252e%252e%252f)",
        r"(?i)(\/etc\/passwd|\/windows\/system32|\/proc\/self)",
        r"(?i)(c:\\\\windows|c:\\\\winnt|/usr/bin|/usr/sbin)",
    ],
    'command_injection': [
        r"(?i)(;|&&|\|\||`|\$\(|\${)",
        r"(?i)(rm\s+-rf|wget\s+http|curl\s+http|nc\s+-e)",
        r"(?i)(bash\s+-i|sh\s+-i|/bin/sh|/bin/bash)",
        r"(?i)(python\s+-c|perl\s+-e|ruby\s+-e|php\s+-r)",
    ],
    'ldap_injection': [
        r"(?i)(\*\||\*\(|\|\(|&\()",
        r"(?i)(objectClass=\*|uid=\*|cn=\*)",
    ],
    'xxe': [
        r"(?i)(<!ENTITY|<!DOCTYPE|SYSTEM\s+\"file:|SYSTEM\s+\"http:)",
        r"(?i)(%xxe;|%dtd;|%eval;)",
    ],
    'brute_force': [
        r"(?i)(failed\s+login|authentication\s+failed|invalid\s+credentials)",
        r"(?i)(401\s+unauthorized|403\s+forbidden)",
    ],
    'csrf': [
        r"(?i)(csrf\s+token\s+invalid|missing\s+csrf|csrf\s+validation\s+failed)",
    ],
    'session_hijacking': [
        r"(?i)(session\s+hijacking|session\s+fixation|ip\s+mismatch|user-agent\s+mismatch)",
    ],
}

class AttackDetector:
    """Real-time attack detection and response system"""
    
    def __init__(self):
        self.redis_client = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)
        self.attack_counters = defaultdict(lambda: defaultdict(int))
        self.blocked_ips = set()
        self.recent_events = deque(maxlen=10000)
        self.severity_thresholds = {
            'critical': 1,
            'high': 3,
            'medium': 5,
            'low': 10
        }
        
        # Setup logging
        logging.basicConfig(
            level=logging.INFO,
            format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
            handlers=[
                logging.FileHandler('/var/log/attack-detector.log'),
                logging.StreamHandler()
            ]
        )
        self.logger = logging.getLogger(__name__)
    
    def detect_attack(self, log_entry: Dict) -> List[Tuple[str, str, str]]:
        """
        Detect attacks in log entry
        Returns: List of (attack_type, severity, details)
        """
        detected_attacks = []
        
        # Extract relevant fields
        message = log_entry.get('message', '')
        ip_address = log_entry.get('source_ip', '')
        user_agent = log_entry.get('user_agent', '')
        url = log_entry.get('url', '')
        method = log_entry.get('method', '')
        
        # Check for attack patterns
        for attack_type, patterns in ATTACK_PATTERNS.items():
            for pattern in patterns:
                if re.search(pattern, message) or re.search(pattern, url):
                    severity = self.calculate_severity(attack_type, ip_address)
                    details = f"Pattern matched: {pattern[:50]}..."
                    detected_attacks.append((attack_type, severity, details))
                    break
        
        # Check for anomalies
        anomalies = self.detect_anomalies(log_entry)
        detected_attacks.extend(anomalies)
        
        # Check for known attack signatures
        signatures = self.check_signatures(log_entry)
        detected_attacks.extend(signatures)
        
        return detected_attacks
    
    def detect_anomalies(self, log_entry: Dict) -> List[Tuple[str, str, str]]:
        """Detect behavioral anomalies"""
        anomalies = []
        ip_address = log_entry.get('source_ip', '')
        
        if not ip_address:
            return anomalies
        
        # Check request rate
        request_count = self.redis_client.incr(f"req_count:{ip_address}")
        self.redis_client.expire(f"req_count:{ip_address}", 60)
        
        if request_count > 100:
            anomalies.append(('rate_limiting', 'high', f'High request rate: {request_count}/min'))
        
        # Check failed auth attempts
        if 'authentication failed' in log_entry.get('message', '').lower():
            auth_failures = self.redis_client.incr(f"auth_fail:{ip_address}")
            self.redis_client.expire(f"auth_fail:{ip_address}", 300)
            
            if auth_failures > 5:
                anomalies.append(('brute_force', 'critical', f'Multiple auth failures: {auth_failures}'))
        
        # Check geographic anomalies
        geo_anomaly = self.check_geo_anomaly(ip_address)
        if geo_anomaly:
            anomalies.append(('geo_anomaly', 'medium', geo_anomaly))
        
        # Check time-based anomalies
        time_anomaly = self.check_time_anomaly(log_entry)
        if time_anomaly:
            anomalies.append(('time_anomaly', 'low', time_anomaly))
        
        return anomalies
    
    def check_signatures(self, log_entry: Dict) -> List[Tuple[str, str, str]]:
        """Check for known attack signatures"""
        signatures = []
        
        # Check for known malicious IPs
        ip_address = log_entry.get('source_ip', '')
        if ip_address in self.get_threat_intel_ips():
            signatures.append(('known_attacker', 'critical', f'IP in threat intelligence: {ip_address}'))
        
        # Check for malware signatures
        payload = log_entry.get('payload', '')
        malware = self.check_malware_signatures(payload)
        if malware:
            signatures.append(('malware', 'critical', f'Malware detected: {malware}'))
        
        return signatures
    
    def calculate_severity(self, attack_type: str, ip_address: str) -> str:
        """Calculate attack severity based on type and history"""
        # Increment counter
        self.attack_counters[ip_address][attack_type] += 1
        count = self.attack_counters[ip_address][attack_type]
        
        # Determine severity
        if attack_type in ['sql_injection', 'command_injection', 'xxe']:
            return 'critical'
        elif count > 10:
            return 'critical'
        elif count > 5:
            return 'high'
        elif count > 2:
            return 'medium'
        else:
            return 'low'
    
    def respond_to_attack(self, attack_type: str, severity: str, ip_address: str, details: str):
        """Automated response to detected attacks"""
        self.logger.warning(f"Attack detected: {attack_type} from {ip_address} - Severity: {severity}")
        
        # Record attack
        self.record_attack(attack_type, severity, ip_address, details)
        
        # Determine response based on severity
        if severity == 'critical':
            self.block_ip_immediately(ip_address)
            self.send_alert('critical', attack_type, ip_address, details)
            self.trigger_incident_response(attack_type, ip_address)
        elif severity == 'high':
            self.block_ip_temporarily(ip_address, 3600)
            self.send_alert('high', attack_type, ip_address, details)
        elif severity == 'medium':
            self.rate_limit_ip(ip_address)
            self.send_alert('medium', attack_type, ip_address, details)
        else:
            self.log_suspicious_activity(ip_address, attack_type, details)
    
    def block_ip_immediately(self, ip_address: str):
        """Immediately block IP using fail2ban and iptables"""
        try:
            # Add to fail2ban
            import subprocess
            subprocess.run(['fail2ban-client', 'set', 'olgulve-critical', 'banip', ip_address], check=True)
            
            # Add to iptables directly
            subprocess.run(['iptables', '-A', 'INPUT', '-s', ip_address, '-j', 'DROP'], check=True)
            
            # Add to blocked list
            self.blocked_ips.add(ip_address)
            self.redis_client.sadd('blocked_ips', ip_address)
            
            self.logger.info(f"IP {ip_address} blocked immediately")
        except Exception as e:
            self.logger.error(f"Failed to block IP {ip_address}: {e}")
    
    def block_ip_temporarily(self, ip_address: str, duration: int):
        """Temporarily block IP for specified duration"""
        try:
            import subprocess
            subprocess.run(['fail2ban-client', 'set', 'olgulve-high', 'banip', ip_address], check=True)
            
            # Set expiration in Redis
            self.redis_client.setex(f"temp_block:{ip_address}", duration, "blocked")
            
            self.logger.info(f"IP {ip_address} blocked for {duration} seconds")
        except Exception as e:
            self.logger.error(f"Failed to temporarily block IP {ip_address}: {e}")
    
    def rate_limit_ip(self, ip_address: str):
        """Apply rate limiting to IP"""
        self.redis_client.setex(f"rate_limit:{ip_address}", 600, "limited")
        self.logger.info(f"Rate limiting applied to IP {ip_address}")
    
    def send_alert(self, severity: str, attack_type: str, ip_address: str, details: str):
        """Send security alert via email"""
        try:
            msg = MIMEMultipart()
            msg['From'] = 'security@olgulve.dk'
            msg['To'] = ALERT_EMAIL
            msg['Subject'] = f'[{severity.upper()}] Security Alert: {attack_type}'
            
            body = f"""
            Security Alert Details:
            
            Attack Type: {attack_type}
            Severity: {severity.upper()}
            Source IP: {ip_address}
            Time: {datetime.now().isoformat()}
            Details: {details}
            
            Automated response has been initiated.
            
            Please review the security dashboard for more information.
            """
            
            msg.attach(MIMEText(body, 'plain'))
            
            # Send email (simplified for example)
            self.logger.info(f"Alert sent: {attack_type} from {ip_address}")
        except Exception as e:
            self.logger.error(f"Failed to send alert: {e}")
    
    def trigger_incident_response(self, attack_type: str, ip_address: str):
        """Trigger automated incident response procedures"""
        # Create incident ticket
        incident_id = f"INC-{datetime.now().strftime('%Y%m%d%H%M%S')}"
        
        incident_data = {
            'id': incident_id,
            'type': attack_type,
            'source_ip': ip_address,
            'timestamp': datetime.now().isoformat(),
            'status': 'active',
            'response_actions': []
        }
        
        # Store incident
        self.redis_client.hset('incidents', incident_id, json.dumps(incident_data))
        
        # Execute response playbook
        self.execute_response_playbook(attack_type, incident_data)
        
        self.logger.info(f"Incident response triggered: {incident_id}")
    
    def execute_response_playbook(self, attack_type: str, incident_data: Dict):
        """Execute predefined response playbook for attack type"""
        playbooks = {
            'sql_injection': [
                'block_source_ip',
                'enable_waf_strict_mode',
                'backup_database',
                'audit_database_queries',
                'notify_dev_team'
            ],
            'command_injection': [
                'block_source_ip',
                'isolate_affected_container',
                'capture_forensics',
                'restart_affected_service',
                'notify_security_team'
            ],
            'brute_force': [
                'block_source_ip',
                'enforce_captcha',
                'reset_affected_accounts',
                'notify_users'
            ]
        }
        
        actions = playbooks.get(attack_type, ['block_source_ip', 'notify_security_team'])
        
        for action in actions:
            self.execute_action(action, incident_data)
            incident_data['response_actions'].append({
                'action': action,
                'timestamp': datetime.now().isoformat(),
                'status': 'completed'
            })
    
    def execute_action(self, action: str, incident_data: Dict):
        """Execute specific response action"""
        self.logger.info(f"Executing action: {action} for incident {incident_data['id']}")
        # Implement specific actions here
    
    def record_attack(self, attack_type: str, severity: str, ip_address: str, details: str):
        """Record attack in database for analysis"""
        attack_record = {
            'timestamp': datetime.now().isoformat(),
            'type': attack_type,
            'severity': severity,
            'source_ip': ip_address,
            'details': details
        }
        
        # Store in Redis
        self.redis_client.lpush('attack_log', json.dumps(attack_record))
        self.redis_client.ltrim('attack_log', 0, 9999)  # Keep last 10000 attacks
        
        # Update statistics
        self.redis_client.hincrby('attack_stats', attack_type, 1)
        self.redis_client.hincrby('attack_stats', f"{attack_type}:{severity}", 1)
    
    def log_suspicious_activity(self, ip_address: str, activity_type: str, details: str):
        """Log suspicious activity for analysis"""
        self.logger.info(f"Suspicious activity: {activity_type} from {ip_address} - {details}")
        
        log_entry = {
            'timestamp': datetime.now().isoformat(),
            'ip_address': ip_address,
            'activity_type': activity_type,
            'details': details
        }
        
        self.redis_client.lpush('suspicious_activity', json.dumps(log_entry))
        self.redis_client.ltrim('suspicious_activity', 0, 4999)  # Keep last 5000 entries
    
    def check_geo_anomaly(self, ip_address: str) -> Optional[str]:
        """Check for geographic anomalies"""
        # Simplified - would use GeoIP database in production
        return None
    
    def check_time_anomaly(self, log_entry: Dict) -> Optional[str]:
        """Check for time-based anomalies"""
        hour = datetime.now().hour
        if 2 <= hour <= 5:  # Unusual hours
            return f"Activity during unusual hours: {hour}:00"
        return None
    
    def get_threat_intel_ips(self) -> Set[str]:
        """Get list of known malicious IPs from threat intelligence"""
        # Would integrate with threat intel feeds
        return set()
    
    def check_malware_signatures(self, payload: str) -> Optional[str]:
        """Check for malware signatures in payload"""
        # Simplified malware detection
        malware_sigs = {
            'webshell': ['eval(', 'system(', 'exec(', 'passthru('],
            'backdoor': ['nc -e', 'bash -i', '/bin/sh', 'cmd.exe'],
            'cryptominer': ['stratum+tcp', 'xmrig', 'minerd']
        }
        
        for malware_type, sigs in malware_sigs.items():
            for sig in sigs:
                if sig in payload:
                    return malware_type
        return None
    
    async def monitor_logs(self):
        """Main monitoring loop"""
        self.logger.info("Attack detection system started")
        
        while True:
            try:
                # Get latest log entries from Redis queue
                log_entry = self.redis_client.brpop('log_queue', timeout=1)
                
                if log_entry:
                    _, data = log_entry
                    entry = json.loads(data)
                    
                    # Detect attacks
                    attacks = self.detect_attack(entry)
                    
                    # Respond to detected attacks
                    for attack_type, severity, details in attacks:
                        ip_address = entry.get('source_ip', 'unknown')
                        self.respond_to_attack(attack_type, severity, ip_address, details)
                    
                    # Store for analysis
                    self.recent_events.append(entry)
                
                # Periodic cleanup
                if time.time() % 300 == 0:
                    self.cleanup_old_data()
                
            except Exception as e:
                self.logger.error(f"Error in monitoring loop: {e}")
                await asyncio.sleep(1)
    
    def cleanup_old_data(self):
        """Clean up old data and reset counters"""
        # Reset attack counters for IPs with no recent activity
        for ip in list(self.attack_counters.keys()):
            if not self.redis_client.exists(f"req_count:{ip}"):
                del self.attack_counters[ip]
    
    def run(self):
        """Start the attack detection system"""
        asyncio.run(self.monitor_logs())

if __name__ == "__main__":
    detector = AttackDetector()
    detector.run()