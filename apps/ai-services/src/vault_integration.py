"""
Vault Integration for AI Services
Secure secrets management for Python applications
"""

import os
import sys
import logging
from pathlib import Path

# Add vault client to path
vault_client_path = Path(__file__).parent.parent.parent.parent / 'infrastructure' / 'vault' / 'clients' / 'python'
sys.path.insert(0, str(vault_client_path))

from vault_client import VaultClient, initialize_vault, VaultClientError

logger = logging.getLogger(__name__)


class VaultSecretManager:
    """Singleton Vault secret manager for AI services"""
    
    _instance = None
    _initialized = False
    
    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(VaultSecretManager, cls).__new__(cls)
        return cls._instance
    
    def __init__(self):
        if not self._initialized:
            self.vault_client = None
            self.secrets = {}
            VaultSecretManager._initialized = True
    
    def initialize(self):
        """Initialize Vault connection and load secrets"""
        if self.vault_client:
            return
        
        try:
            logger.info("Initializing Vault connection...")
            
            # Check if Vault credentials are available
            if os.environ.get('VAULT_ROLE_ID') and os.environ.get('VAULT_SECRET_ID'):
                self.vault_client = initialize_vault()
                self.secrets = self.vault_client.load_application_secrets()
                
                # Inject secrets into environment
                for key, value in self.secrets.items():
                    os.environ[key] = value
                
                logger.info(f"✅ Vault initialized successfully")
                logger.info(f"📦 Loaded {len(self.secrets)} secrets from Vault")
            else:
                logger.warning("⚠️  Vault credentials not found, using local .env file")
                logger.warning("⚠️  SECURITY WARNING: Plaintext secrets in .env are not secure!")
                
        except Exception as e:
            logger.error(f"❌ Failed to initialize Vault: {str(e)}")
            logger.warning("⚠️  Falling back to .env file (INSECURE)")
    
    def get_secret(self, key: str) -> str:
        """Get a secret value"""
        return self.secrets.get(key) or os.environ.get(key, '')
    
    def get_database_url(self) -> str:
        """Get database URL with dynamic credentials"""
        if self.vault_client:
            try:
                creds = self.vault_client.get_database_credentials('readwrite')
                db_name = os.environ.get('POSTGRES_DB', 'olgulve_crm')
                return f"postgresql://{creds['username']}:{creds['password']}@postgres:5432/{db_name}"
            except Exception as e:
                logger.error(f"Failed to get dynamic database credentials: {str(e)}")
        
        # Fallback to static credentials
        return os.environ.get('DATABASE_URL', '')
    
    def get_redis_config(self) -> dict:
        """Get Redis configuration"""
        if self.vault_client:
            try:
                redis_secrets = self.vault_client.get_secret('redis')
                return {
                    'host': redis_secrets.get('redis_host', 'redis'),
                    'port': int(redis_secrets.get('redis_port', 6379)),
                    'password': redis_secrets.get('redis_password'),
                    'db': 0
                }
            except Exception as e:
                logger.error(f"Failed to get Redis config from Vault: {str(e)}")
        
        # Fallback
        return {
            'host': os.environ.get('REDIS_HOST', 'redis'),
            'port': int(os.environ.get('REDIS_PORT', 6379)),
            'password': os.environ.get('REDIS_PASSWORD'),
            'db': 0
        }
    
    def get_rabbitmq_url(self) -> str:
        """Get RabbitMQ connection URL"""
        if self.vault_client:
            try:
                rabbit_secrets = self.vault_client.get_secret('rabbitmq')
                return (
                    f"amqp://{rabbit_secrets['rabbitmq_user']}:"
                    f"{rabbit_secrets['rabbitmq_password']}@"
                    f"{rabbit_secrets['rabbitmq_host']}:{rabbit_secrets['rabbitmq_port']}"
                )
            except Exception as e:
                logger.error(f"Failed to get RabbitMQ URL from Vault: {str(e)}")
        
        # Fallback
        return os.environ.get('RABBITMQ_URL', 'amqp://admin:admin@rabbitmq:5672')
    
    def get_minio_config(self) -> dict:
        """Get MinIO configuration"""
        if self.vault_client:
            try:
                minio_secrets = self.vault_client.get_secret('minio')
                return {
                    'endpoint': os.environ.get('MINIO_ENDPOINT', 'minio:9000'),
                    'access_key': minio_secrets['minio_access_key'],
                    'secret_key': minio_secrets['minio_secret_key'],
                    'secure': False  # Set to True for HTTPS
                }
            except Exception as e:
                logger.error(f"Failed to get MinIO config from Vault: {str(e)}")
        
        # Fallback
        return {
            'endpoint': os.environ.get('MINIO_ENDPOINT', 'minio:9000'),
            'access_key': os.environ.get('MINIO_ACCESS_KEY', 'minioadmin'),
            'secret_key': os.environ.get('MINIO_SECRET_KEY', 'minioadmin'),
            'secure': False
        }
    
    def encrypt(self, data: str) -> str:
        """Encrypt sensitive data"""
        if self.vault_client:
            try:
                return self.vault_client.encrypt('app-encryption', data)
            except Exception as e:
                logger.error(f"Encryption failed: {str(e)}")
        
        # Fallback to base64 (NOT secure, development only)
        import base64
        return base64.b64encode(data.encode()).decode()
    
    def decrypt(self, ciphertext: str) -> str:
        """Decrypt sensitive data"""
        if self.vault_client:
            try:
                return self.vault_client.decrypt('app-encryption', ciphertext)
            except Exception as e:
                logger.error(f"Decryption failed: {str(e)}")
        
        # Fallback from base64 (NOT secure, development only)
        import base64
        return base64.b64decode(ciphertext).decode()
    
    def refresh(self):
        """Refresh secrets from Vault"""
        if self.vault_client:
            self.vault_client.clear_cache()
            self.secrets = self.vault_client.load_application_secrets()
            
            # Update environment
            for key, value in self.secrets.items():
                os.environ[key] = value
            
            logger.info("✅ Secrets refreshed from Vault")
    
    def shutdown(self):
        """Graceful shutdown"""
        if self.vault_client:
            self.vault_client.shutdown()
            logger.info("Vault connection closed")


# Create singleton instance
vault_manager = VaultSecretManager()


def init_vault_for_worker():
    """Initialize Vault for worker processes"""
    vault_manager.initialize()
    return vault_manager


# FastAPI dependency
def get_vault():
    """FastAPI dependency for Vault access"""
    return vault_manager


# Flask integration
def init_vault_flask(app):
    """Initialize Vault for Flask application"""
    vault_manager.initialize()
    
    @app.before_request
    def before_request():
        from flask import g
        g.vault = vault_manager
    
    return vault_manager


if __name__ == "__main__":
    # Test Vault integration
    logging.basicConfig(level=logging.INFO)
    
    vault_manager.initialize()
    
    # Test getting secrets
    print(f"Database URL: {vault_manager.get_database_url()}")
    print(f"Redis config: {vault_manager.get_redis_config()}")
    print(f"RabbitMQ URL: {vault_manager.get_rabbitmq_url()}")
    print(f"MinIO config: {vault_manager.get_minio_config()}")
    
    # Test encryption
    test_data = "Sensitive information"
    encrypted = vault_manager.encrypt(test_data)
    decrypted = vault_manager.decrypt(encrypted)
    assert test_data == decrypted
    print("✅ Encryption test passed")
    
    vault_manager.shutdown()