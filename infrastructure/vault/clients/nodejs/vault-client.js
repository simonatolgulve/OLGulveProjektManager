/**
 * HashiCorp Vault Client for Node.js Applications
 * Secure secrets management for OLGulve Project Manager
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

class VaultClient {
    constructor(config = {}) {
        this.vaultAddr = config.vaultAddr || process.env.VAULT_ADDR || 'https://127.0.0.1:8200';
        this.roleId = config.roleId || process.env.VAULT_ROLE_ID;
        this.secretId = config.secretId || process.env.VAULT_SECRET_ID;
        this.namespace = config.namespace || process.env.VAULT_NAMESPACE;
        this.token = null;
        this.tokenExpiry = null;
        this.secretCache = new Map();
        this.cacheExpiry = new Map();
        this.cacheTTL = config.cacheTTL || 300000; // 5 minutes default
        
        // TLS configuration for secure connection
        this.agent = new https.Agent({
            rejectUnauthorized: process.env.NODE_ENV === 'production',
            ca: config.caCert || process.env.VAULT_CACERT
        });
    }

    /**
     * Authenticate with Vault using AppRole
     */
    async authenticate() {
        if (this.token && this.tokenExpiry && Date.now() < this.tokenExpiry) {
            return this.token;
        }

        if (!this.roleId || !this.secretId) {
            throw new Error('Vault role_id and secret_id are required for authentication');
        }

        try {
            const response = await this.makeRequest('/v1/auth/approle/login', 'POST', {
                role_id: this.roleId,
                secret_id: this.secretId
            });

            this.token = response.auth.client_token;
            this.tokenExpiry = Date.now() + (response.auth.lease_duration * 1000);
            
            // Schedule token renewal
            this.scheduleTokenRenewal(response.auth.lease_duration);
            
            return this.token;
        } catch (error) {
            console.error('Vault authentication failed:', error.message);
            throw new Error('Failed to authenticate with Vault');
        }
    }

    /**
     * Schedule automatic token renewal
     */
    scheduleTokenRenewal(leaseDuration) {
        // Renew at 75% of lease duration
        const renewalTime = leaseDuration * 0.75 * 1000;
        
        setTimeout(async () => {
            try {
                await this.renewToken();
            } catch (error) {
                console.error('Token renewal failed:', error.message);
                // Re-authenticate if renewal fails
                this.token = null;
                await this.authenticate();
            }
        }, renewalTime);
    }

    /**
     * Renew the current token
     */
    async renewToken() {
        if (!this.token) {
            throw new Error('No token to renew');
        }

        const response = await this.makeRequest('/v1/auth/token/renew-self', 'POST', {}, {
            'X-Vault-Token': this.token
        });

        this.tokenExpiry = Date.now() + (response.auth.lease_duration * 1000);
        this.scheduleTokenRenewal(response.auth.lease_duration);
        
        return response.auth;
    }

    /**
     * Get a secret from Vault
     */
    async getSecret(path, options = {}) {
        // Check cache first
        const cacheKey = `${path}:${JSON.stringify(options)}`;
        if (this.secretCache.has(cacheKey)) {
            const expiry = this.cacheExpiry.get(cacheKey);
            if (expiry && Date.now() < expiry) {
                return this.secretCache.get(cacheKey);
            }
        }

        // Ensure we're authenticated
        if (!this.token) {
            await this.authenticate();
        }

        try {
            const response = await this.makeRequest(`/v1/secret/data/${path}`, 'GET', null, {
                'X-Vault-Token': this.token
            });

            const secretData = response.data.data;
            
            // Cache the secret
            this.secretCache.set(cacheKey, secretData);
            this.cacheExpiry.set(cacheKey, Date.now() + this.cacheTTL);
            
            return secretData;
        } catch (error) {
            console.error(`Failed to get secret ${path}:`, error.message);
            throw error;
        }
    }

    /**
     * Get database credentials
     */
    async getDatabaseCredentials(role = 'readwrite') {
        if (!this.token) {
            await this.authenticate();
        }

        try {
            const response = await this.makeRequest(`/v1/database/creds/${role}`, 'GET', null, {
                'X-Vault-Token': this.token
            });

            return {
                username: response.data.username,
                password: response.data.password,
                expiry: Date.now() + (response.lease_duration * 1000)
            };
        } catch (error) {
            console.error(`Failed to get database credentials for role ${role}:`, error.message);
            throw error;
        }
    }

    /**
     * Encrypt data using Transit engine
     */
    async encrypt(keyName, plaintext) {
        if (!this.token) {
            await this.authenticate();
        }

        const base64Plaintext = Buffer.from(plaintext).toString('base64');
        
        try {
            const response = await this.makeRequest(`/v1/transit/encrypt/${keyName}`, 'POST', {
                plaintext: base64Plaintext
            }, {
                'X-Vault-Token': this.token
            });

            return response.data.ciphertext;
        } catch (error) {
            console.error(`Failed to encrypt data with key ${keyName}:`, error.message);
            throw error;
        }
    }

    /**
     * Decrypt data using Transit engine
     */
    async decrypt(keyName, ciphertext) {
        if (!this.token) {
            await this.authenticate();
        }

        try {
            const response = await this.makeRequest(`/v1/transit/decrypt/${keyName}`, 'POST', {
                ciphertext: ciphertext
            }, {
                'X-Vault-Token': this.token
            });

            return Buffer.from(response.data.plaintext, 'base64').toString();
        } catch (error) {
            console.error(`Failed to decrypt data with key ${keyName}:`, error.message);
            throw error;
        }
    }

    /**
     * Load all application secrets
     */
    async loadApplicationSecrets() {
        const secrets = {};
        
        try {
            // Load authentication secrets
            const authSecrets = await this.getSecret('auth');
            secrets.JWT_SECRET = authSecrets.jwt_secret;
            secrets.NEXTAUTH_SECRET = authSecrets.nextauth_secret;
            secrets.AUTH_SECRET = authSecrets.auth_secret;
            
            // Load database credentials
            const dbSecrets = await this.getSecret('database');
            secrets.DATABASE_URL = `postgresql://${dbSecrets.postgres_user}:${dbSecrets.postgres_password}@postgres:5432/${dbSecrets.postgres_db}`;
            
            // Load Redis credentials
            const redisSecrets = await this.getSecret('redis');
            secrets.REDIS_URL = `redis://:${redisSecrets.redis_password}@${redisSecrets.redis_host}:${redisSecrets.redis_port}`;
            
            // Load MinIO credentials
            const minioSecrets = await this.getSecret('minio');
            secrets.MINIO_ACCESS_KEY = minioSecrets.minio_access_key;
            secrets.MINIO_SECRET_KEY = minioSecrets.minio_secret_key;
            secrets.MINIO_ROOT_PASSWORD = minioSecrets.minio_root_password;
            
            // Load RabbitMQ credentials
            const rabbitSecrets = await this.getSecret('rabbitmq');
            secrets.RABBITMQ_URL = `amqp://${rabbitSecrets.rabbitmq_user}:${rabbitSecrets.rabbitmq_password}@${rabbitSecrets.rabbitmq_host}:${rabbitSecrets.rabbitmq_port}`;
            
            return secrets;
        } catch (error) {
            console.error('Failed to load application secrets:', error.message);
            throw error;
        }
    }

    /**
     * Make HTTP request to Vault
     */
    async makeRequest(path, method, data = null, headers = {}) {
        const url = new URL(path, this.vaultAddr);
        
        const options = {
            method,
            headers: {
                'Content-Type': 'application/json',
                ...headers
            },
            agent: this.agent
        };

        if (this.namespace) {
            options.headers['X-Vault-Namespace'] = this.namespace;
        }

        return new Promise((resolve, reject) => {
            const req = https.request(url, options, (res) => {
                let responseData = '';

                res.on('data', (chunk) => {
                    responseData += chunk;
                });

                res.on('end', () => {
                    try {
                        const parsedData = JSON.parse(responseData);
                        
                        if (res.statusCode >= 200 && res.statusCode < 300) {
                            resolve(parsedData);
                        } else {
                            reject(new Error(parsedData.errors ? parsedData.errors.join(', ') : 'Vault request failed'));
                        }
                    } catch (error) {
                        reject(new Error('Failed to parse Vault response'));
                    }
                });
            });

            req.on('error', reject);

            if (data) {
                req.write(JSON.stringify(data));
            }

            req.end();
        });
    }

    /**
     * Clear secret cache
     */
    clearCache() {
        this.secretCache.clear();
        this.cacheExpiry.clear();
    }

    /**
     * Graceful shutdown
     */
    async shutdown() {
        this.clearCache();
        this.token = null;
        this.tokenExpiry = null;
    }
}

/**
 * Express middleware for Vault integration
 */
function vaultMiddleware(vaultClient) {
    return async (req, res, next) => {
        try {
            // Attach vault client to request
            req.vault = vaultClient;
            
            // Load secrets if not already loaded
            if (!req.app.locals.secrets) {
                req.app.locals.secrets = await vaultClient.loadApplicationSecrets();
            }
            
            next();
        } catch (error) {
            console.error('Vault middleware error:', error.message);
            res.status(500).json({ error: 'Failed to load secure configuration' });
        }
    };
}

/**
 * Initialize Vault client from environment or config file
 */
async function initializeVault(configPath = null) {
    let config = {};
    
    // Load config from file if provided
    if (configPath && fs.existsSync(configPath)) {
        config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
    
    // Override with environment variables
    config.vaultAddr = process.env.VAULT_ADDR || config.vaultAddr;
    config.roleId = process.env.VAULT_ROLE_ID || config.roleId;
    config.secretId = process.env.VAULT_SECRET_ID || config.secretId;
    
    const client = new VaultClient(config);
    await client.authenticate();
    
    return client;
}

module.exports = {
    VaultClient,
    vaultMiddleware,
    initializeVault
};