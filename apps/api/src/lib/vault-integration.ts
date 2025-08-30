/**
 * Vault Integration for API Server
 * Replaces plaintext .env with secure secrets from HashiCorp Vault
 */

import { VaultClient, initializeVault } from '../../../../infrastructure/vault/clients/nodejs/vault-client';

export class VaultSecretManager {
    private static instance: VaultSecretManager;
    private vaultClient: VaultClient | null = null;
    private secrets: Record<string, string> = {};
    private initialized = false;

    private constructor() {}

    public static getInstance(): VaultSecretManager {
        if (!VaultSecretManager.instance) {
            VaultSecretManager.instance = new VaultSecretManager();
        }
        return VaultSecretManager.instance;
    }

    /**
     * Initialize Vault connection and load secrets
     */
    public async initialize(): Promise<void> {
        if (this.initialized) {
            return;
        }

        try {
            console.log('Initializing Vault connection...');
            
            // Use Vault if credentials are provided
            if (process.env.VAULT_ROLE_ID && process.env.VAULT_SECRET_ID) {
                this.vaultClient = await initializeVault();
                this.secrets = await this.vaultClient.loadApplicationSecrets();
                
                // Inject secrets into process.env
                Object.keys(this.secrets).forEach(key => {
                    process.env[key] = this.secrets[key];
                });
                
                console.log('✅ Vault initialized successfully');
                console.log(`📦 Loaded ${Object.keys(this.secrets).length} secrets from Vault`);
            } else {
                console.warn('⚠️  Vault credentials not found, using local .env file');
                console.warn('⚠️  SECURITY WARNING: Plaintext secrets in .env are not secure!');
            }
            
            this.initialized = true;
        } catch (error) {
            console.error('❌ Failed to initialize Vault:', error);
            console.warn('⚠️  Falling back to .env file (INSECURE)');
            this.initialized = true;
        }
    }

    /**
     * Get a secret value
     */
    public getSecret(key: string): string | undefined {
        return this.secrets[key] || process.env[key];
    }

    /**
     * Get database URL with dynamic credentials
     */
    public async getDatabaseUrl(): Promise<string> {
        if (this.vaultClient) {
            try {
                const creds = await this.vaultClient.getDatabaseCredentials('readwrite');
                const dbName = process.env.POSTGRES_DB || 'olgulve_crm';
                return `postgresql://${creds.username}:${creds.password}@postgres:5432/${dbName}`;
            } catch (error) {
                console.error('Failed to get dynamic database credentials:', error);
            }
        }
        
        // Fallback to static credentials
        return process.env.DATABASE_URL || '';
    }

    /**
     * Encrypt sensitive data
     */
    public async encrypt(data: string): Promise<string> {
        if (this.vaultClient) {
            return await this.vaultClient.encrypt('app-encryption', data);
        }
        // Fallback to base64 encoding (NOT secure, just for development)
        return Buffer.from(data).toString('base64');
    }

    /**
     * Decrypt sensitive data
     */
    public async decrypt(ciphertext: string): Promise<string> {
        if (this.vaultClient) {
            return await this.vaultClient.decrypt('app-encryption', ciphertext);
        }
        // Fallback from base64 (NOT secure, just for development)
        return Buffer.from(ciphertext, 'base64').toString();
    }

    /**
     * Refresh secrets from Vault
     */
    public async refresh(): Promise<void> {
        if (this.vaultClient) {
            this.vaultClient.clearCache();
            this.secrets = await this.vaultClient.loadApplicationSecrets();
            
            // Update process.env
            Object.keys(this.secrets).forEach(key => {
                process.env[key] = this.secrets[key];
            });
            
            console.log('✅ Secrets refreshed from Vault');
        }
    }

    /**
     * Graceful shutdown
     */
    public async shutdown(): Promise<void> {
        if (this.vaultClient) {
            await this.vaultClient.shutdown();
            console.log('Vault connection closed');
        }
    }
}

// Export singleton instance
export const vaultManager = VaultSecretManager.getInstance();

// Express middleware
export const vaultMiddleware = async (req: any, res: any, next: any) => {
    try {
        await vaultManager.initialize();
        req.vault = vaultManager;
        next();
    } catch (error) {
        console.error('Vault middleware error:', error);
        res.status(500).json({ error: 'Security initialization failed' });
    }
};