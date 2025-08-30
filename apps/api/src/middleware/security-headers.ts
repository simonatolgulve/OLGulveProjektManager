import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * Security headers middleware for comprehensive protection
 * Implements OWASP security headers best practices
 * 
 * Security Features:
 * - Content Security Policy (CSP) with nonce support
 * - Strict Transport Security (HSTS)
 * - X-Frame-Options for clickjacking protection
 * - X-Content-Type-Options for MIME type sniffing protection
 * - X-XSS-Protection for XSS protection (legacy browsers)
 * - Referrer Policy for privacy
 * - Permissions Policy for feature control
 * - Cross-Origin policies for isolation
 * 
 * OWASP References:
 * - Secure Headers Project
 * - Content Security Policy Cheat Sheet
 * - HTTP Strict Transport Security Cheat Sheet
 */

interface SecurityHeadersOptions {
  // CSP configuration
  enableCSP?: boolean;
  cspDirectives?: Record<string, string[]>;
  useNonce?: boolean;
  reportUri?: string;
  
  // HSTS configuration
  enableHSTS?: boolean;
  hstsMaxAge?: number;
  hstsIncludeSubDomains?: boolean;
  hstsPreload?: boolean;
  
  // Frame options
  frameOptions?: 'DENY' | 'SAMEORIGIN' | 'ALLOW-FROM';
  frameAllowFrom?: string;
  
  // Other security headers
  enableXSSProtection?: boolean;
  enableNoSniff?: boolean;
  referrerPolicy?: string;
  permissionsPolicy?: Record<string, string[]>;
  
  // CORS configuration
  corsOrigin?: string | string[] | boolean;
  corsCredentials?: boolean;
  
  // Custom headers
  customHeaders?: Record<string, string>;
}

export class SecurityHeaders {
  private readonly defaultOptions: SecurityHeadersOptions = {
    enableCSP: true,
    useNonce: true,
    enableHSTS: true,
    hstsMaxAge: 31536000, // 1 year
    hstsIncludeSubDomains: true,
    hstsPreload: true,
    frameOptions: 'DENY',
    enableXSSProtection: true,
    enableNoSniff: true,
    referrerPolicy: 'strict-origin-when-cross-origin',
    corsCredentials: true
  };
  
  private readonly defaultCSPDirectives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", "'unsafe-eval'"], // Will be replaced with nonce
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'https:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'"],
    'media-src': ["'self'"],
    'object-src': ["'none'"],
    'frame-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    'upgrade-insecure-requests': [],
    'block-all-mixed-content': []
  };
  
  private readonly defaultPermissionsPolicy = {
    'accelerometer': ['none'],
    'ambient-light-sensor': ['none'],
    'autoplay': ['self'],
    'battery': ['none'],
    'camera': ['none'],
    'display-capture': ['none'],
    'document-domain': ['none'],
    'encrypted-media': ['self'],
    'fullscreen': ['self'],
    'geolocation': ['none'],
    'gyroscope': ['none'],
    'magnetometer': ['none'],
    'microphone': ['none'],
    'midi': ['none'],
    'payment': ['none'],
    'picture-in-picture': ['self'],
    'publickey-credentials-get': ['self'],
    'screen-wake-lock': ['none'],
    'sync-xhr': ['self'],
    'usb': ['none'],
    'xr-spatial-tracking': ['none']
  };
  
  private options: SecurityHeadersOptions;
  
  constructor(options?: SecurityHeadersOptions) {
    this.options = { ...this.defaultOptions, ...options };
    
    // Merge CSP directives
    if (this.options.enableCSP) {
      this.options.cspDirectives = {
        ...this.defaultCSPDirectives,
        ...(options?.cspDirectives || {})
      };
    }
    
    // Merge permissions policy
    this.options.permissionsPolicy = {
      ...this.defaultPermissionsPolicy,
      ...(options?.permissionsPolicy || {})
    };
  }
  
  /**
   * Generate CSP nonce
   */
  private generateNonce(): string {
    return crypto.randomBytes(16).toString('base64');
  }
  
  /**
   * Build CSP header value
   */
  private buildCSP(nonce?: string): string {
    if (!this.options.cspDirectives) {
      return '';
    }
    
    const directives = { ...this.options.cspDirectives };
    
    // Add nonce to script-src if enabled
    if (nonce && this.options.useNonce) {
      const scriptSrc = directives['script-src'] || ["'self'"];
      // Remove unsafe-inline when using nonce
      const filteredScriptSrc = scriptSrc.filter(src => 
        src !== "'unsafe-inline'" && src !== "'unsafe-eval'"
      );
      directives['script-src'] = [...filteredScriptSrc, `'nonce-${nonce}'`];
      
      // Also add nonce to style-src if needed
      const styleSrc = directives['style-src'] || ["'self'"];
      const filteredStyleSrc = styleSrc.filter(src => src !== "'unsafe-inline'");
      directives['style-src'] = [...filteredStyleSrc, `'nonce-${nonce}'`];
    }
    
    // Add report-uri if configured
    if (this.options.reportUri) {
      directives['report-uri'] = [this.options.reportUri];
    }
    
    // Build the CSP string
    return Object.entries(directives)
      .map(([key, values]) => {
        if (values.length === 0) {
          return key;
        }
        return `${key} ${values.join(' ')}`;
      })
      .join('; ');
  }
  
  /**
   * Build HSTS header value
   */
  private buildHSTS(): string {
    const parts = [`max-age=${this.options.hstsMaxAge}`];
    
    if (this.options.hstsIncludeSubDomains) {
      parts.push('includeSubDomains');
    }
    
    if (this.options.hstsPreload) {
      parts.push('preload');
    }
    
    return parts.join('; ');
  }
  
  /**
   * Build Permissions Policy header value
   */
  private buildPermissionsPolicy(): string {
    if (!this.options.permissionsPolicy) {
      return '';
    }
    
    return Object.entries(this.options.permissionsPolicy)
      .map(([feature, allowList]) => {
        if (allowList.length === 0) {
          return `${feature}=()`;
        }
        if (allowList.includes('none')) {
          return `${feature}=()`;
        }
        const values = allowList.map(val => 
          val === 'self' ? 'self' : `"${val}"`
        ).join(' ');
        return `${feature}=(${values})`;
      })
      .join(', ');
  }
  
  /**
   * Build frame options header value
   */
  private buildFrameOptions(): string {
    if (this.options.frameOptions === 'ALLOW-FROM' && this.options.frameAllowFrom) {
      return `ALLOW-FROM ${this.options.frameAllowFrom}`;
    }
    return this.options.frameOptions || 'DENY';
  }
  
  /**
   * Main middleware function
   */
  public middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      try {
        // Generate nonce for this request if CSP is enabled
        let nonce: string | undefined;
        if (this.options.enableCSP && this.options.useNonce) {
          nonce = this.generateNonce();
          // Make nonce available to templates
          res.locals.cspNonce = nonce;
        }
        
        // Content Security Policy
        if (this.options.enableCSP) {
          const cspValue = this.buildCSP(nonce);
          if (cspValue) {
            res.setHeader('Content-Security-Policy', cspValue);
            // Also set report-only header for monitoring
            if (process.env.NODE_ENV === 'development') {
              res.setHeader('Content-Security-Policy-Report-Only', cspValue);
            }
          }
        }
        
        // HTTP Strict Transport Security
        if (this.options.enableHSTS) {
          res.setHeader('Strict-Transport-Security', this.buildHSTS());
        }
        
        // X-Frame-Options
        res.setHeader('X-Frame-Options', this.buildFrameOptions());
        
        // X-Content-Type-Options
        if (this.options.enableNoSniff) {
          res.setHeader('X-Content-Type-Options', 'nosniff');
        }
        
        // X-XSS-Protection (for legacy browsers)
        if (this.options.enableXSSProtection) {
          res.setHeader('X-XSS-Protection', '1; mode=block');
        }
        
        // Referrer Policy
        if (this.options.referrerPolicy) {
          res.setHeader('Referrer-Policy', this.options.referrerPolicy);
        }
        
        // Permissions Policy (formerly Feature Policy)
        const permissionsPolicy = this.buildPermissionsPolicy();
        if (permissionsPolicy) {
          res.setHeader('Permissions-Policy', permissionsPolicy);
        }
        
        // Cross-Origin Headers for enhanced isolation
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        
        // Remove potentially dangerous headers
        res.removeHeader('X-Powered-By');
        res.removeHeader('Server');
        
        // Add custom security headers
        if (this.options.customHeaders) {
          Object.entries(this.options.customHeaders).forEach(([header, value]) => {
            res.setHeader(header, value);
          });
        }
        
        // CORS headers if configured
        if (this.options.corsOrigin) {
          const origin = req.headers.origin;
          
          if (this.options.corsOrigin === true) {
            res.setHeader('Access-Control-Allow-Origin', origin || '*');
          } else if (typeof this.options.corsOrigin === 'string') {
            res.setHeader('Access-Control-Allow-Origin', this.options.corsOrigin);
          } else if (Array.isArray(this.options.corsOrigin)) {
            if (origin && this.options.corsOrigin.includes(origin)) {
              res.setHeader('Access-Control-Allow-Origin', origin);
            }
          }
          
          if (this.options.corsCredentials) {
            res.setHeader('Access-Control-Allow-Credentials', 'true');
          }
          
          // Handle preflight requests
          if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 
              'Content-Type, Authorization, X-Requested-With, X-Request-ID, X-Correlation-ID');
            res.setHeader('Access-Control-Max-Age', '86400'); // 24 hours
            return res.status(204).end();
          }
        }
        
        // Add security context headers
        res.setHeader('X-Request-ID', req.headers['x-request-id'] || crypto.randomUUID());
        res.setHeader('X-Content-Security-Policy-Nonce', nonce || '');
        
        next();
      } catch (error) {
        console.error('Security headers middleware error:', error);
        // Continue without setting headers to avoid breaking the application
        next();
      }
    };
  }
  
  /**
   * Get environment-specific configuration
   */
  public static getEnvironmentConfig(): SecurityHeadersOptions {
    const isProduction = process.env.NODE_ENV === 'production';
    const isDevelopment = process.env.NODE_ENV === 'development';
    
    if (isProduction) {
      return {
        enableCSP: true,
        useNonce: true,
        enableHSTS: true,
        hstsMaxAge: 63072000, // 2 years
        hstsIncludeSubDomains: true,
        hstsPreload: true,
        frameOptions: 'DENY',
        enableXSSProtection: true,
        enableNoSniff: true,
        referrerPolicy: 'strict-origin-when-cross-origin',
        reportUri: process.env.CSP_REPORT_URI || '/api/security/csp-report',
        corsOrigin: process.env.CORS_ORIGIN ? 
          process.env.CORS_ORIGIN.split(',') : false,
        corsCredentials: true
      };
    }
    
    if (isDevelopment) {
      return {
        enableCSP: true,
        useNonce: false, // Disable nonce in dev for hot reload
        enableHSTS: false, // Disable HSTS in dev
        frameOptions: 'SAMEORIGIN',
        enableXSSProtection: true,
        enableNoSniff: true,
        referrerPolicy: 'no-referrer-when-downgrade',
        corsOrigin: true, // Allow all origins in dev
        corsCredentials: true,
        cspDirectives: {
          'default-src': ["'self'"],
          'script-src': ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'http://localhost:*'],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'http:', 'https:'],
          'connect-src': ["'self'", 'ws://localhost:*', 'http://localhost:*'],
          'frame-src': ["'self'", 'http://localhost:*']
        }
      };
    }
    
    // Default configuration
    return {};
  }
  
  /**
   * Create CSP report endpoint handler
   */
  public static cspReportHandler() {
    return (req: Request, res: Response) => {
      const report = req.body;
      
      // Log CSP violation
      console.warn('CSP Violation Report:', {
        documentUri: report['document-uri'],
        violatedDirective: report['violated-directive'],
        blockedUri: report['blocked-uri'],
        originalPolicy: report['original-policy'],
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        timestamp: new Date().toISOString()
      });
      
      // Store in database or send to monitoring service
      // This would integrate with your audit logging system
      
      res.status(204).end();
    };
  }
}

// Export pre-configured instances
export const productionSecurityHeaders = new SecurityHeaders(
  SecurityHeaders.getEnvironmentConfig()
);

export const developmentSecurityHeaders = new SecurityHeaders({
  ...SecurityHeaders.getEnvironmentConfig(),
  enableCSP: false, // Disable CSP for easier development
  enableHSTS: false
});

// Export middleware function for easy use
export const securityHeadersMiddleware = () => {
  const headers = process.env.NODE_ENV === 'production' ? 
    productionSecurityHeaders : developmentSecurityHeaders;
  
  return headers.middleware();
};

export default securityHeadersMiddleware;