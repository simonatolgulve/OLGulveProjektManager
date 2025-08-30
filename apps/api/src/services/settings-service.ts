import { prisma } from '../lib/prisma';

export interface PortalSettings {
  id?: string;
  isEnabled: boolean;
  requireEmailVerification: boolean;
  allowSelfRegistration: boolean;
  maxSessionHours: number;
  maintenanceMode: boolean;
  maintenanceMessage?: string;
  supportEmail?: string;
  supportPhone?: string;
  companyName?: string;
  logoUrl?: string;
  primaryColor?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CustomerSettings {
  customerId: string;
  preferences: {
    emailNotifications?: boolean;
    projectUpdates?: boolean;
    messageNotifications?: boolean;
    weeklyDigest?: boolean;
    marketingEmails?: boolean;
  };
}

class SettingsService {
  private static instance: SettingsService;
  private cachedSettings: PortalSettings | null = null;
  private cacheExpiry: number = 0;
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  static getInstance(): SettingsService {
    if (!SettingsService.instance) {
      SettingsService.instance = new SettingsService();
    }
    return SettingsService.instance;
  }

  async getPortalSettings(): Promise<PortalSettings> {
    try {
      // Check cache first
      if (this.cachedSettings && Date.now() < this.cacheExpiry) {
        return this.cachedSettings;
      }

      let settings = await prisma.customerPortalSettings.findFirst();
      
      if (!settings) {
        // Create default settings if none exist
        settings = await prisma.customerPortalSettings.create({
          data: {
            isEnabled: true,
            requireEmailVerification: true,
            allowSelfRegistration: false,
            maxSessionHours: 24,
            maintenanceMode: false,
            supportEmail: 'support@olgulve.dk',
            companyName: 'OL Gulve',
            primaryColor: '#1976d2'
          }
        });
      }

      // Cache the settings
      this.cachedSettings = settings;
      this.cacheExpiry = Date.now() + this.CACHE_DURATION;

      return settings;
    } catch (error) {
      console.error('Failed to get portal settings:', error);
      
      // Return default settings on error
      return {
        isEnabled: true,
        requireEmailVerification: true,
        allowSelfRegistration: false,
        maxSessionHours: 24,
        maintenanceMode: false,
        supportEmail: 'support@olgulve.dk',
        companyName: 'OL Gulve',
        primaryColor: '#1976d2'
      };
    }
  }

  async updatePortalSettings(updates: Partial<PortalSettings>): Promise<PortalSettings> {
    try {
      let settings = await prisma.customerPortalSettings.findFirst();
      
      if (!settings) {
        // Create with updates if none exist
        settings = await prisma.customerPortalSettings.create({
          data: {
            isEnabled: true,
            requireEmailVerification: true,
            allowSelfRegistration: false,
            maxSessionHours: 24,
            maintenanceMode: false,
            supportEmail: 'support@olgulve.dk',
            companyName: 'OL Gulve',
            primaryColor: '#1976d2',
            ...updates
          }
        });
      } else {
        // Update existing settings
        settings = await prisma.customerPortalSettings.update({
          where: { id: settings.id },
          data: {
            ...updates,
            updatedAt: new Date()
          }
        });
      }

      // Clear cache
      this.cachedSettings = null;
      this.cacheExpiry = 0;

      return settings;
    } catch (error) {
      console.error('Failed to update portal settings:', error);
      throw new Error('Failed to update settings');
    }
  }

  async isPortalEnabled(): Promise<boolean> {
    try {
      const settings = await this.getPortalSettings();
      return settings.isEnabled && !settings.maintenanceMode;
    } catch (error) {
      console.error('Failed to check if portal is enabled:', error);
      return false;
    }
  }

  async isInMaintenanceMode(): Promise<{ inMaintenance: boolean; message?: string }> {
    try {
      const settings = await this.getPortalSettings();
      return {
        inMaintenance: settings.maintenanceMode,
        message: settings.maintenanceMessage
      };
    } catch (error) {
      console.error('Failed to check maintenance mode:', error);
      return { inMaintenance: false };
    }
  }

  async getCustomerSettings(customerId: string): Promise<CustomerSettings> {
    try {
      const preferences = await prisma.customerNotificationPreference.findFirst({
        where: { customerId }
      });

      if (!preferences) {
        // Return default preferences
        return {
          customerId,
          preferences: {
            emailNotifications: true,
            projectUpdates: true,
            messageNotifications: true,
            weeklyDigest: false,
            marketingEmails: false
          }
        };
      }

      return {
        customerId,
        preferences: {
          emailNotifications: preferences.emailNotifications,
          projectUpdates: preferences.projectUpdates,
          messageNotifications: preferences.messageNotifications,
          weeklyDigest: preferences.weeklyDigest,
          marketingEmails: preferences.marketingEmails
        }
      };
    } catch (error) {
      console.error('Failed to get customer settings:', error);
      return {
        customerId,
        preferences: {
          emailNotifications: true,
          projectUpdates: true,
          messageNotifications: true,
          weeklyDigest: false,
          marketingEmails: false
        }
      };
    }
  }

  async updateCustomerSettings(customerId: string, preferences: CustomerSettings['preferences']): Promise<CustomerSettings> {
    try {
      const updatedPreferences = await prisma.customerNotificationPreference.upsert({
        where: { customerId },
        update: {
          ...preferences,
          updatedAt: new Date()
        },
        create: {
          customerId,
          ...preferences
        }
      });

      return {
        customerId,
        preferences: {
          emailNotifications: updatedPreferences.emailNotifications,
          projectUpdates: updatedPreferences.projectUpdates,
          messageNotifications: updatedPreferences.messageNotifications,
          weeklyDigest: updatedPreferences.weeklyDigest,
          marketingEmails: updatedPreferences.marketingEmails
        }
      };
    } catch (error) {
      console.error('Failed to update customer settings:', error);
      throw new Error('Failed to update customer settings');
    }
  }

  async validateSettings(settings: Partial<PortalSettings>): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    if (settings.maxSessionHours !== undefined) {
      if (settings.maxSessionHours < 1 || settings.maxSessionHours > 168) {
        errors.push('Max session hours must be between 1 and 168 (1 week)');
      }
    }

    if (settings.supportEmail !== undefined) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (settings.supportEmail && !emailRegex.test(settings.supportEmail)) {
        errors.push('Support email must be a valid email address');
      }
    }

    if (settings.supportPhone !== undefined) {
      const phoneRegex = /^\+?[\d\s\-\(\)]{8,}$/;
      if (settings.supportPhone && !phoneRegex.test(settings.supportPhone)) {
        errors.push('Support phone must be a valid phone number');
      }
    }

    if (settings.primaryColor !== undefined) {
      const colorRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
      if (settings.primaryColor && !colorRegex.test(settings.primaryColor)) {
        errors.push('Primary color must be a valid hex color code');
      }
    }

    if (settings.logoUrl !== undefined) {
      try {
        if (settings.logoUrl) {
          new URL(settings.logoUrl);
        }
      } catch {
        errors.push('Logo URL must be a valid URL');
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  async getMaintenanceStatus(): Promise<{
    enabled: boolean;
    message?: string;
    estimatedEndTime?: Date;
  }> {
    try {
      const settings = await this.getPortalSettings();
      return {
        enabled: settings.maintenanceMode,
        message: settings.maintenanceMessage
      };
    } catch (error) {
      console.error('Failed to get maintenance status:', error);
      return { enabled: false };
    }
  }

  async enableMaintenanceMode(message?: string): Promise<PortalSettings> {
    try {
      return await this.updatePortalSettings({
        maintenanceMode: true,
        maintenanceMessage: message || 'The portal is temporarily unavailable for maintenance. Please check back later.'
      });
    } catch (error) {
      console.error('Failed to enable maintenance mode:', error);
      throw new Error('Failed to enable maintenance mode');
    }
  }

  async disableMaintenanceMode(): Promise<PortalSettings> {
    try {
      return await this.updatePortalSettings({
        maintenanceMode: false,
        maintenanceMessage: null
      });
    } catch (error) {
      console.error('Failed to disable maintenance mode:', error);
      throw new Error('Failed to disable maintenance mode');
    }
  }

  // Clear the cache manually if needed
  clearCache(): void {
    this.cachedSettings = null;
    this.cacheExpiry = 0;
  }
}

export const settingsService = SettingsService.getInstance();
export { SettingsService };