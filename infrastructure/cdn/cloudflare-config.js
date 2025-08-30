// CloudFlare CDN Configuration for OLGulve
// Production-ready CDN setup with caching, optimization, and security

const cloudflareConfig = {
  // CloudFlare Zone Configuration
  zone: {
    id: process.env.CLOUDFLARE_ZONE_ID,
    name: 'olgulve.com',
    plan: 'pro', // pro plan for advanced features
  },

  // Page Rules for optimal caching
  pageRules: [
    {
      // Static assets - aggressive caching
      target: '*.olgulve.com/static/*',
      actions: {
        cache_level: 'cache_everything',
        edge_cache_ttl: 31536000, // 1 year
        browser_cache_ttl: 2678400, // 31 days
        always_online: 'on',
        rocket_loader: 'on',
        minify: {
          html: 'on',
          css: 'on',
          javascript: 'on'
        }
      }
    },
    {
      // Images - optimize and cache
      target: '*.olgulve.com/images/*',
      actions: {
        cache_level: 'cache_everything',
        edge_cache_ttl: 31536000, // 1 year
        browser_cache_ttl: 2678400, // 31 days
        polish: 'lossless', // Image optimization
        webp: 'on', // Automatic WebP conversion
        mirage: 'on' // Mobile image optimization
      }
    },
    {
      // API endpoints - bypass cache
      target: '*.olgulve.com/api/*',
      actions: {
        cache_level: 'bypass',
        disable_performance: false,
        security_level: 'high'
      }
    },
    {
      // Next.js static files
      target: '*.olgulve.com/_next/static/*',
      actions: {
        cache_level: 'cache_everything',
        edge_cache_ttl: 31536000,
        browser_cache_ttl: 31536000,
        always_online: 'on'
      }
    },
    {
      // Next.js data files
      target: '*.olgulve.com/_next/data/*',
      actions: {
        cache_level: 'cache_everything',
        edge_cache_ttl: 60, // 1 minute
        browser_cache_ttl: 0, // No browser cache
        respect_strong_etag: 'on'
      }
    },
    {
      // Documents and PDFs
      target: '*.olgulve.com/documents/*',
      actions: {
        cache_level: 'cache_everything',
        edge_cache_ttl: 86400, // 1 day
        browser_cache_ttl: 3600, // 1 hour
        always_online: 'on'
      }
    }
  ],

  // Cache Rules (newer API)
  cacheRules: {
    // Default cache behavior
    default: {
      cacheEverything: false,
      respectStrongEtags: true,
      respectCacheControl: true,
      defaultTTL: 300, // 5 minutes
      maxTTL: 31536000, // 1 year
      bypassCache: {
        cookie: ['session', 'auth_token'],
        header: ['Authorization']
      }
    },

    // Specific path rules
    paths: {
      '/static': {
        ttl: 31536000,
        cacheKey: {
          includeQueryString: false,
          includeHeaders: [],
          includeCookies: []
        }
      },
      '/images': {
        ttl: 2678400,
        cacheKey: {
          includeQueryString: ['v', 'quality'],
          includeHeaders: ['Accept'],
          includeCookies: []
        }
      },
      '/_next/static': {
        ttl: 31536000,
        immutable: true
      },
      '/api': {
        bypass: true
      }
    }
  },

  // Transform Rules for optimization
  transformRules: [
    {
      name: 'Add security headers',
      phase: 'http_response_headers_transform',
      expression: 'true',
      actions: [
        {
          type: 'set',
          header: 'X-Content-Type-Options',
          value: 'nosniff'
        },
        {
          type: 'set',
          header: 'X-Frame-Options',
          value: 'SAMEORIGIN'
        },
        {
          type: 'set',
          header: 'Referrer-Policy',
          value: 'strict-origin-when-cross-origin'
        },
        {
          type: 'set',
          header: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=()'
        }
      ]
    },
    {
      name: 'Cache control for static assets',
      phase: 'http_response_headers_transform',
      expression: 'http.request.uri.path matches "^/static/"',
      actions: [
        {
          type: 'set',
          header: 'Cache-Control',
          value: 'public, max-age=31536000, immutable'
        }
      ]
    }
  ],

  // Workers for edge computing
  workers: {
    routes: [
      {
        pattern: '*.olgulve.com/optimize/*',
        script: 'image-optimizer'
      },
      {
        pattern: '*.olgulve.com/api/edge/*',
        script: 'edge-api'
      }
    ]
  },

  // Argo Smart Routing for performance
  argo: {
    enabled: true,
    tieredCaching: true,
    smartRouting: true
  },

  // Load Balancing configuration
  loadBalancer: {
    name: 'olgulve-lb',
    defaultPools: ['primary-pool'],
    fallbackPool: 'backup-pool',
    proxied: true,
    sessionAffinity: 'cookie',
    sessionAffinityTtl: 1800, // 30 minutes
    
    pools: {
      'primary-pool': {
        origins: [
          {
            name: 'primary-1',
            address: process.env.PRIMARY_SERVER_1,
            weight: 1,
            enabled: true
          },
          {
            name: 'primary-2',
            address: process.env.PRIMARY_SERVER_2,
            weight: 1,
            enabled: true
          }
        ],
        checkRegions: ['WEUR', 'EEUR'],
        minimumOrigins: 1,
        monitor: {
          path: '/health',
          interval: 60,
          timeout: 5,
          retries: 2,
          expectedCodes: '200-299'
        }
      },
      'backup-pool': {
        origins: [
          {
            name: 'backup-1',
            address: process.env.BACKUP_SERVER,
            weight: 1,
            enabled: true
          }
        ]
      }
    }
  },

  // Rate Limiting rules
  rateLimiting: [
    {
      threshold: 100,
      period: 60, // 100 requests per minute
      match: {
        request: {
          urlPattern: '*/api/*'
        }
      },
      action: 'challenge'
    },
    {
      threshold: 1000,
      period: 60, // 1000 requests per minute
      match: {
        request: {
          urlPattern: '*'
        }
      },
      action: 'log'
    }
  ],

  // WAF (Web Application Firewall) rules
  waf: {
    enabled: true,
    rules: {
      managed: {
        cloudflare: {
          owasp: {
            enabled: true,
            sensitivity: 'medium',
            actionMode: 'challenge'
          }
        }
      },
      custom: [
        {
          name: 'Block suspicious user agents',
          expression: 'http.user_agent contains "bot" and not http.user_agent contains "googlebot"',
          action: 'block'
        },
        {
          name: 'Rate limit login attempts',
          expression: 'http.request.uri.path eq "/api/auth/login"',
          rateLimit: {
            threshold: 5,
            period: 300, // 5 attempts per 5 minutes
            action: 'challenge'
          }
        }
      ]
    }
  },

  // Analytics and monitoring
  analytics: {
    webAnalytics: true,
    rumAnalytics: true,
    logpush: {
      enabled: true,
      dataset: 'http_requests',
      destination: process.env.LOGPUSH_DESTINATION,
      fields: [
        'ClientIP',
        'ClientRequestHost',
        'ClientRequestMethod',
        'ClientRequestURI',
        'EdgeResponseStatus',
        'EdgeResponseBytes',
        'CacheCacheStatus',
        'EdgeServerIP',
        'EdgeTimeToFirstByteMs',
        'EdgeResponseCompressionRatio'
      ]
    }
  },

  // Image optimization settings
  images: {
    polish: 'lossless',
    webp: true,
    resizing: {
      enabled: true,
      variants: [
        { width: 320, quality: 85, format: 'webp' },  // Mobile
        { width: 768, quality: 85, format: 'webp' },  // Tablet
        { width: 1920, quality: 90, format: 'webp' }, // Desktop
        { width: 3840, quality: 90, format: 'webp' }  // 4K
      ]
    }
  },

  // Performance features
  performance: {
    autoMinify: {
      html: true,
      css: true,
      javascript: true
    },
    brotli: true,
    http2: true,
    http3: true,
    zeroRTT: true,
    earlyHints: true,
    rocketLoader: true,
    railgun: false, // Requires enterprise plan
    prefetchUrls: [
      '/api/projects',
      '/api/dashboard/stats',
      '/_next/static/*'
    ]
  },

  // Caching strategies
  cachingStrategies: {
    'static-assets': {
      pattern: /\.(js|css|woff2?|ttf|otf|eot|svg|ico)$/,
      ttl: 31536000,
      browserTTL: 2678400,
      cacheKey: ['uri', 'query-string'],
      bypassConditions: []
    },
    'images': {
      pattern: /\.(jpg|jpeg|png|gif|webp|avif)$/,
      ttl: 2678400,
      browserTTL: 86400,
      cacheKey: ['uri', 'query-string', 'accept-header'],
      bypassConditions: [],
      transformations: ['polish', 'webp', 'resize']
    },
    'html-pages': {
      pattern: /\.html$|\/$/,
      ttl: 300,
      browserTTL: 0,
      cacheKey: ['uri', 'device-type'],
      bypassConditions: ['cookie:session', 'cookie:auth']
    },
    'api-responses': {
      pattern: /^\/api\//,
      ttl: 0,
      browserTTL: 0,
      bypass: true
    }
  }
};

// Helper functions for CloudFlare API
class CloudFlareManager {
  constructor(config) {
    this.config = config;
    this.apiToken = process.env.CLOUDFLARE_API_TOKEN;
    this.accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    this.baseUrl = 'https://api.cloudflare.com/client/v4';
  }

  async purgeCache(options = {}) {
    const { files, tags, everything } = options;
    
    const endpoint = `/zones/${this.config.zone.id}/purge_cache`;
    const body = everything 
      ? { purge_everything: true }
      : { files, tags };
    
    return this.makeRequest('POST', endpoint, body);
  }

  async createPageRule(rule) {
    const endpoint = `/zones/${this.config.zone.id}/pagerules`;
    return this.makeRequest('POST', endpoint, rule);
  }

  async updateCacheSettings(settings) {
    const endpoint = `/zones/${this.config.zone.id}/settings/cache_level`;
    return this.makeRequest('PATCH', endpoint, { value: settings });
  }

  async getAnalytics(since, until) {
    const endpoint = `/zones/${this.config.zone.id}/analytics/dashboard`;
    const params = new URLSearchParams({ since, until });
    return this.makeRequest('GET', `${endpoint}?${params}`);
  }

  async makeRequest(method, endpoint, body = null) {
    const options = {
      method,
      headers: {
        'Authorization': `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json'
      }
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${this.baseUrl}${endpoint}`, options);
    const data = await response.json();

    if (!data.success) {
      throw new Error(`CloudFlare API error: ${JSON.stringify(data.errors)}`);
    }

    return data.result;
  }

  // Cache warming function
  async warmCache(urls) {
    console.log(`Warming cache for ${urls.length} URLs...`);
    
    const results = await Promise.allSettled(
      urls.map(url => 
        fetch(url, { 
          method: 'GET',
          headers: { 'CF-Cache-Warm': 'true' }
        })
      )
    );

    const successful = results.filter(r => r.status === 'fulfilled').length;
    console.log(`Cache warming complete: ${successful}/${urls.length} successful`);
    
    return results;
  }

  // Generate cache key for debugging
  generateCacheKey(url, options = {}) {
    const { queryParams = true, headers = [], cookies = [] } = options;
    
    let key = url;
    
    if (!queryParams) {
      key = url.split('?')[0];
    }
    
    // Add headers to cache key
    headers.forEach(header => {
      key += `:${header}`;
    });
    
    // Add cookies to cache key
    cookies.forEach(cookie => {
      key += `:${cookie}`;
    });
    
    return key;
  }
}

module.exports = {
  cloudflareConfig,
  CloudFlareManager
};