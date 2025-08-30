"""
HashiCorp Vault Client for Python Applications
Secure secrets management for OLGulve Project Manager
"""

import os
import json
import time
import base64
import logging
import threading
from typing import Dict, Any, Optional, Tuple
from datetime import datetime, timedelta
import requests
from urllib3.exceptions import InsecureRequestWarning
from functools import wraps
import hvac

# Suppress SSL warnings for development
requests.packages.urllib3.disable_warnings(category=InsecureRequestWarning)

logger = logging.getLogger(__name__)


class VaultClientError(Exception):
    """Custom exception for Vault client errors"""
    pass


class VaultClient:
    """
    HashiCorp Vault client for secure secrets management
    """
    
    def __init__(self, config: Optional[Dict[str, Any]] = None):
        """
        Initialize Vault client
        
        Args:
            config: Configuration dictionary containing:
                - vault_addr: Vault server address
                - role_id: AppRole role ID
                - secret_id: AppRole secret ID
                - namespace: Vault namespace (optional)
                - cache_ttl: Cache TTL in seconds (default: 300)
        """
        config = config or {}
        
        self.vault_addr = config.get('vault_addr') or os.environ.get('VAULT_ADDR', 'https://127.0.0.1:8200')
        self.role_id = config.get('role_id') or os.environ.get('VAULT_ROLE_ID')
        self.secret_id = config.get('secret_id') or os.environ.get('VAULT_SECRET_ID')
        self.namespace = config.get('namespace') or os.environ.get('VAULT_NAMESPACE')
        self.cache_ttl = config.get('cache_ttl', 300)
        
        # Initialize hvac client
        self.client = hvac.Client(
            url=self.vault_addr,
            namespace=self.namespace,
            verify=os.environ.get('NODE_ENV') == 'production'
        )
        
        # Token management
        self.token = None
        self.token_expiry = None
        self._renewal_timer = None
        
        # Secret cache
        self._secret_cache = {}
        self._cache_expiry = {}
        self._cache_lock = threading.Lock()
        
        # Authenticate on initialization
        self.authenticate()
    
    def authenticate(self) -> str:
        """
        Authenticate with Vault using AppRole
        
        Returns:
            Authentication token
        """
        if self.token and self.token_expiry and datetime.now() < self.token_expiry:
            return self.token
        
        if not self.role_id or not self.secret_id:
            raise VaultClientError("Vault role_id and secret_id are required for authentication")
        
        try:
            # Authenticate using AppRole
            response = self.client.auth.approle.login(
                role_id=self.role_id,
                secret_id=self.secret_id
            )
            
            self.token = response['auth']['client_token']
            self.client.token = self.token
            
            # Calculate token expiry
            lease_duration = response['auth']['lease_duration']
            self.token_expiry = datetime.now() + timedelta(seconds=lease_duration)
            
            # Schedule token renewal
            self._schedule_token_renewal(lease_duration)
            
            logger.info("Successfully authenticated with Vault")
            return self.token
            
        except Exception as e:
            logger.error(f"Vault authentication failed: {str(e)}")
            raise VaultClientError(f"Failed to authenticate with Vault: {str(e)}")
    
    def _schedule_token_renewal(self, lease_duration: int):
        """
        Schedule automatic token renewal
        
        Args:
            lease_duration: Token lease duration in seconds
        """
        # Cancel existing timer if any
        if self._renewal_timer:
            self._renewal_timer.cancel()
        
        # Renew at 75% of lease duration
        renewal_time = lease_duration * 0.75
        
        self._renewal_timer = threading.Timer(renewal_time, self._renew_token)
        self._renewal_timer.daemon = True
        self._renewal_timer.start()
    
    def _renew_token(self):
        """Renew the current token"""
        try:
            response = self.client.auth.token.renew_self()
            lease_duration = response['auth']['lease_duration']
            self.token_expiry = datetime.now() + timedelta(seconds=lease_duration)
            
            # Schedule next renewal
            self._schedule_token_renewal(lease_duration)
            
            logger.info("Successfully renewed Vault token")
            
        except Exception as e:
            logger.error(f"Token renewal failed: {str(e)}")
            # Re-authenticate if renewal fails
            self.token = None
            self.authenticate()
    
    def get_secret(self, path: str, mount_point: str = 'secret') -> Dict[str, Any]:
        """
        Get a secret from Vault
        
        Args:
            path: Secret path
            mount_point: KV mount point (default: 'secret')
            
        Returns:
            Secret data dictionary
        """
        cache_key = f"{mount_point}:{path}"
        
        # Check cache first
        with self._cache_lock:
            if cache_key in self._secret_cache:
                expiry = self._cache_expiry.get(cache_key)
                if expiry and datetime.now() < expiry:
                    logger.debug(f"Returning cached secret for {path}")
                    return self._secret_cache[cache_key]
        
        # Ensure we're authenticated
        if not self.token:
            self.authenticate()
        
        try:
            # Read secret from Vault
            response = self.client.secrets.kv.v2.read_secret_version(
                path=path,
                mount_point=mount_point
            )
            
            secret_data = response['data']['data']
            
            # Cache the secret
            with self._cache_lock:
                self._secret_cache[cache_key] = secret_data
                self._cache_expiry[cache_key] = datetime.now() + timedelta(seconds=self.cache_ttl)
            
            return secret_data
            
        except Exception as e:
            logger.error(f"Failed to get secret {path}: {str(e)}")
            raise VaultClientError(f"Failed to get secret: {str(e)}")
    
    def get_database_credentials(self, role: str = 'readwrite') -> Dict[str, Any]:
        """
        Get dynamic database credentials
        
        Args:
            role: Database role (readonly, readwrite, admin)
            
        Returns:
            Dictionary with username, password, and expiry
        """
        if not self.token:
            self.authenticate()
        
        try:
            response = self.client.read(f'database/creds/{role}')
            
            return {
                'username': response['data']['username'],
                'password': response['data']['password'],
                'expiry': datetime.now() + timedelta(seconds=response['lease_duration'])
            }
            
        except Exception as e:
            logger.error(f"Failed to get database credentials for role {role}: {str(e)}")
            raise VaultClientError(f"Failed to get database credentials: {str(e)}")
    
    def encrypt(self, key_name: str, plaintext: str) -> str:
        """
        Encrypt data using Transit engine
        
        Args:
            key_name: Encryption key name
            plaintext: Data to encrypt
            
        Returns:
            Ciphertext
        """
        if not self.token:
            self.authenticate()
        
        try:
            # Encode plaintext to base64
            plaintext_b64 = base64.b64encode(plaintext.encode()).decode()
            
            response = self.client.secrets.transit.encrypt_data(
                name=key_name,
                plaintext=plaintext_b64
            )
            
            return response['data']['ciphertext']
            
        except Exception as e:
            logger.error(f"Failed to encrypt data with key {key_name}: {str(e)}")
            raise VaultClientError(f"Failed to encrypt data: {str(e)}")
    
    def decrypt(self, key_name: str, ciphertext: str) -> str:
        """
        Decrypt data using Transit engine
        
        Args:
            key_name: Encryption key name
            ciphertext: Data to decrypt
            
        Returns:
            Plaintext
        """
        if not self.token:
            self.authenticate()
        
        try:
            response = self.client.secrets.transit.decrypt_data(
                name=key_name,
                ciphertext=ciphertext
            )
            
            # Decode from base64
            plaintext_b64 = response['data']['plaintext']
            return base64.b64decode(plaintext_b64).decode()
            
        except Exception as e:
            logger.error(f"Failed to decrypt data with key {key_name}: {str(e)}")
            raise VaultClientError(f"Failed to decrypt data: {str(e)}")
    
    def load_application_secrets(self) -> Dict[str, str]:
        """
        Load all application secrets
        
        Returns:
            Dictionary of environment variables
        """
        secrets = {}
        
        try:
            # Load authentication secrets
            auth_secrets = self.get_secret('auth')
            secrets['JWT_SECRET'] = auth_secrets['jwt_secret']
            secrets['NEXTAUTH_SECRET'] = auth_secrets['nextauth_secret']
            secrets['AUTH_SECRET'] = auth_secrets['auth_secret']
            
            # Load database credentials
            db_secrets = self.get_secret('database')
            secrets['DATABASE_URL'] = (
                f"postgresql://{db_secrets['postgres_user']}:"
                f"{db_secrets['postgres_password']}@postgres:5432/"
                f"{db_secrets['postgres_db']}"
            )
            
            # Load Redis credentials
            redis_secrets = self.get_secret('redis')
            secrets['REDIS_URL'] = (
                f"redis://:{redis_secrets['redis_password']}@"
                f"{redis_secrets['redis_host']}:{redis_secrets['redis_port']}"
            )
            
            # Load MinIO credentials
            minio_secrets = self.get_secret('minio')
            secrets['MINIO_ACCESS_KEY'] = minio_secrets['minio_access_key']
            secrets['MINIO_SECRET_KEY'] = minio_secrets['minio_secret_key']
            secrets['MINIO_ROOT_PASSWORD'] = minio_secrets['minio_root_password']
            
            # Load RabbitMQ credentials
            rabbit_secrets = self.get_secret('rabbitmq')
            secrets['RABBITMQ_URL'] = (
                f"amqp://{rabbit_secrets['rabbitmq_user']}:"
                f"{rabbit_secrets['rabbitmq_password']}@"
                f"{rabbit_secrets['rabbitmq_host']}:{rabbit_secrets['rabbitmq_port']}"
            )
            
            # Load monitoring credentials
            monitoring_secrets = self.get_secret('monitoring')
            secrets['GRAFANA_ADMIN_PASSWORD'] = monitoring_secrets['grafana_admin_password']
            secrets['HAPROXY_STATS_PASSWORD'] = monitoring_secrets['haproxy_stats_password']
            secrets['WAZUH_API_PASSWORD'] = monitoring_secrets['wazuh_api_password']
            
            # Load GDPR compliance keys
            gdpr_secrets = self.get_secret('gdpr')
            secrets['GDPR_ENCRYPTION_KEY'] = gdpr_secrets['gdpr_encryption_key']
            secrets['GDPR_API_KEY'] = gdpr_secrets['gdpr_api_key']
            
            return secrets
            
        except Exception as e:
            logger.error(f"Failed to load application secrets: {str(e)}")
            raise VaultClientError(f"Failed to load application secrets: {str(e)}")
    
    def clear_cache(self):
        """Clear secret cache"""
        with self._cache_lock:
            self._secret_cache.clear()
            self._cache_expiry.clear()
    
    def shutdown(self):
        """Graceful shutdown"""
        if self._renewal_timer:
            self._renewal_timer.cancel()
        self.clear_cache()
        self.token = None
        self.token_expiry = None


def vault_decorator(vault_client: VaultClient):
    """
    Decorator to inject Vault client into function
    
    Args:
        vault_client: VaultClient instance
    """
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            kwargs['vault'] = vault_client
            return func(*args, **kwargs)
        return wrapper
    return decorator


def initialize_vault(config_path: Optional[str] = None) -> VaultClient:
    """
    Initialize Vault client from environment or config file
    
    Args:
        config_path: Path to configuration file
        
    Returns:
        Initialized VaultClient
    """
    config = {}
    
    # Load config from file if provided
    if config_path and os.path.exists(config_path):
        with open(config_path, 'r') as f:
            config = json.load(f)
    
    # Override with environment variables
    config['vault_addr'] = os.environ.get('VAULT_ADDR', config.get('vault_addr'))
    config['role_id'] = os.environ.get('VAULT_ROLE_ID', config.get('role_id'))
    config['secret_id'] = os.environ.get('VAULT_SECRET_ID', config.get('secret_id'))
    
    client = VaultClient(config)
    
    return client


# Flask/FastAPI middleware
class VaultMiddleware:
    """Middleware for Flask/FastAPI integration"""
    
    def __init__(self, app, vault_client: VaultClient):
        self.app = app
        self.vault_client = vault_client
        self._setup()
    
    def _setup(self):
        """Setup middleware based on framework"""
        # Detect framework
        if hasattr(self.app, 'before_request'):  # Flask
            self._setup_flask()
        elif hasattr(self.app, 'add_middleware'):  # FastAPI
            self._setup_fastapi()
    
    def _setup_flask(self):
        """Setup Flask middleware"""
        @self.app.before_request
        def before_request():
            from flask import g
            g.vault = self.vault_client
            
            # Load secrets if not already loaded
            if not hasattr(self.app, 'secrets'):
                self.app.secrets = self.vault_client.load_application_secrets()
                # Set as environment variables
                for key, value in self.app.secrets.items():
                    os.environ[key] = value
    
    def _setup_fastapi(self):
        """Setup FastAPI middleware"""
        from fastapi import Request
        
        @self.app.middleware("http")
        async def vault_middleware(request: Request, call_next):
            request.state.vault = self.vault_client
            
            # Load secrets if not already loaded
            if not hasattr(self.app.state, 'secrets'):
                self.app.state.secrets = self.vault_client.load_application_secrets()
                # Set as environment variables
                for key, value in self.app.state.secrets.items():
                    os.environ[key] = value
            
            response = await call_next(request)
            return response


if __name__ == "__main__":
    # Example usage
    logging.basicConfig(level=logging.INFO)
    
    try:
        # Initialize client
        vault = initialize_vault()
        
        # Load all secrets
        secrets = vault.load_application_secrets()
        print("Successfully loaded application secrets")
        
        # Get specific secret
        auth_secrets = vault.get_secret('auth')
        print(f"JWT Secret length: {len(auth_secrets.get('jwt_secret', ''))}")
        
        # Test encryption/decryption
        plaintext = "Sensitive data to encrypt"
        ciphertext = vault.encrypt('app-encryption', plaintext)
        decrypted = vault.decrypt('app-encryption', ciphertext)
        assert plaintext == decrypted
        print("Encryption/decryption test passed")
        
        # Cleanup
        vault.shutdown()
        
    except Exception as e:
        logger.error(f"Vault client test failed: {str(e)}")
        exit(1)