/**
 * Lighthouse CI Configuration for CDN Performance Monitoring
 */
module.exports = {
  ci: {
    collect: {
      url: [
        'https://olgulve.com',
        'https://olgulve.com/dashboard',
        'https://olgulve.com/dashboard/estimation',
        'https://olgulve.com/dashboard/sales-leads',
      ],
      startServerCommand: 'npm run start:prod',
      numberOfRuns: 3,
      settings: {
        chromeFlags: '--no-sandbox --disable-dev-shm-usage',
        throttlingMethod: 'simulate',
        throttling: {
          rttMs: 40,
          throughputKbps: 10240,
          cpuSlowdownMultiplier: 1,
          requestLatencyMs: 0,
          downloadThroughputKbps: 0,
          uploadThroughputKbps: 0,
        },
        emulatedFormFactor: 'mobile',
        onlyCategories: ['performance', 'best-practices'],
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', {minScore: 0.8}], // 80% minimum performance score
        'categories:best-practices': ['error', {minScore: 0.9}], // 90% minimum best practices
        
        // Core Web Vitals thresholds for 40% improvement target
        'first-contentful-paint': ['error', {maxNumericValue: 1500}], // 1.5s (good)
        'largest-contentful-paint': ['error', {maxNumericValue: 2500}], // 2.5s (good) 
        'first-input-delay': ['error', {maxNumericValue: 100}], // 100ms (good)
        'cumulative-layout-shift': ['error', {maxNumericValue: 0.1}], // 0.1 (good)
        'speed-index': ['error', {maxNumericValue: 2500}], // 2.5s
        'interactive': ['error', {maxNumericValue: 3500}], // 3.5s
        
        // Resource loading performance
        'total-blocking-time': ['error', {maxNumericValue: 200}], // 200ms
        'max-potential-fid': ['error', {maxNumericValue: 130}], // 130ms
        
        // CDN and caching specific
        'uses-long-cache-ttl': ['error', {minScore: 0.9}],
        'uses-optimized-images': ['error', {minScore: 0.9}],
        'uses-webp-images': ['error', {minScore: 0.9}],
        'uses-text-compression': ['error', {minScore: 0.9}],
        'efficient-animated-content': ['error', {minScore: 0.9}],
        'unused-css-rules': ['warn', {maxNumericValue: 50000}], // 50KB unused CSS
        'unused-javascript': ['warn', {maxNumericValue: 100000}], // 100KB unused JS
        
        // Network performance
        'server-response-time': ['error', {maxNumericValue: 300}], // 300ms TTFB
        'redirects': ['error', {maxNumericValue: 1}], // Max 1 redirect
        'uses-rel-preconnect': ['warn'],
        'uses-rel-preload': ['warn'],
      },
      preset: 'lighthouse:recommended',
    },
    upload: {
      target: 'temporary-public-storage',
      githubAppToken: process.env.LHCI_GITHUB_APP_TOKEN,
    },
    server: {
      port: 9009,
      storage: {
        storageMethod: 'filesystem',
        storagePath: './lhci_reports',
      },
    },
    wizard: {
      // Enable wizard for first time setup
      enabled: false,
    },
  },
  
  // Custom performance budgets aligned with 40% improvement target
  budgets: [
    {
      path: '/',
      timings: [
        {
          metric: 'first-contentful-paint',
          budget: 1500, // 1.5s
          tolerance: 100,
        },
        {
          metric: 'largest-contentful-paint', 
          budget: 2500, // 2.5s
          tolerance: 200,
        },
        {
          metric: 'speed-index',
          budget: 2500, // 2.5s
          tolerance: 200,
        },
        {
          metric: 'interactive',
          budget: 3500, // 3.5s
          tolerance: 300,
        },
      ],
      resourceSizes: [
        {
          resourceType: 'script',
          budget: 400, // 400KB total JS
        },
        {
          resourceType: 'stylesheet',
          budget: 100, // 100KB total CSS
        },
        {
          resourceType: 'image',
          budget: 800, // 800KB total images
        },
        {
          resourceType: 'font',
          budget: 200, // 200KB total fonts
        },
        {
          resourceType: 'document',
          budget: 50, // 50KB HTML
        },
        {
          resourceType: 'total',
          budget: 1600, // 1.6MB total page size
        },
      ],
      resourceCounts: [
        {
          resourceType: 'script',
          budget: 10, // Max 10 JS files
        },
        {
          resourceType: 'stylesheet', 
          budget: 5, // Max 5 CSS files
        },
        {
          resourceType: 'image',
          budget: 20, // Max 20 images
        },
        {
          resourceType: 'font',
          budget: 4, // Max 4 font files
        },
        {
          resourceType: 'total',
          budget: 50, // Max 50 total requests
        },
      ],
    },
    {
      path: '/dashboard',
      timings: [
        {
          metric: 'first-contentful-paint',
          budget: 1800, // Slightly higher for dashboard
          tolerance: 150,
        },
        {
          metric: 'largest-contentful-paint',
          budget: 3000,
          tolerance: 250,
        },
      ],
      resourceSizes: [
        {
          resourceType: 'script',
          budget: 600, // More JS for dashboard functionality
        },
        {
          resourceType: 'total',
          budget: 2000,
        },
      ],
    },
  ],
  
  // CDN-specific custom audits
  customAudits: [
    {
      id: 'cdn-cache-headers',
      title: 'CDN Cache Headers',
      description: 'Checks that static assets have proper cache headers',
      scoreDisplayMode: 'binary',
      implementation: `
        function audit(artifacts, context) {
          const networkRecords = artifacts.NetworkRecords;
          const staticAssets = networkRecords.filter(record => 
            /\\.(js|css|png|jpg|jpeg|gif|webp|avif|woff2?)$/i.test(record.url)
          );
          
          const assetsWithoutCache = staticAssets.filter(asset => {
            const cacheControl = asset.responseHeaders?.find(h => 
              h.name.toLowerCase() === 'cache-control'
            );
            return !cacheControl || !cacheControl.value.includes('max-age');
          });
          
          const passed = assetsWithoutCache.length === 0;
          
          return {
            score: passed ? 1 : 0,
            displayValue: passed ? 
              'All static assets have cache headers' :
              \`\${assetsWithoutCache.length} assets missing cache headers\`,
            details: {
              type: 'table',
              headings: [
                {key: 'url', itemType: 'url', text: 'URL'},
                {key: 'cacheControl', itemType: 'text', text: 'Cache-Control'},
              ],
              items: assetsWithoutCache.map(asset => ({
                url: asset.url,
                cacheControl: asset.responseHeaders?.find(h => 
                  h.name.toLowerCase() === 'cache-control'
                )?.value || 'Missing',
              })),
            },
          };
        }
        
        module.exports = {
          audit,
          meta: {
            id: 'cdn-cache-headers',
            title: 'CDN Cache Headers',
            failureTitle: 'Static assets should have proper cache headers',
            description: 'Proper cache headers improve performance by allowing CDNs and browsers to cache static assets effectively.',
            requiredArtifacts: ['NetworkRecords'],
          },
        };
      `,
    },
    {
      id: 'cdn-compression',
      title: 'CDN Compression',
      description: 'Checks that text assets are compressed',
      scoreDisplayMode: 'binary',
      implementation: `
        function audit(artifacts, context) {
          const networkRecords = artifacts.NetworkRecords;
          const textAssets = networkRecords.filter(record => {
            const mimeType = record.mimeType;
            return mimeType && (
              mimeType.includes('text/') ||
              mimeType.includes('application/javascript') ||
              mimeType.includes('application/json') ||
              mimeType.includes('application/css')
            );
          });
          
          const uncompressedAssets = textAssets.filter(asset => {
            const encoding = asset.responseHeaders?.find(h => 
              h.name.toLowerCase() === 'content-encoding'
            );
            return !encoding || (!encoding.value.includes('gzip') && !encoding.value.includes('br'));
          });
          
          const passed = uncompressedAssets.length === 0;
          
          return {
            score: passed ? 1 : 0,
            displayValue: passed ? 
              'All text assets are compressed' :
              \`\${uncompressedAssets.length} text assets not compressed\`,
            details: {
              type: 'table',
              headings: [
                {key: 'url', itemType: 'url', text: 'URL'},
                {key: 'size', itemType: 'bytes', text: 'Size'},
                {key: 'encoding', itemType: 'text', text: 'Content-Encoding'},
              ],
              items: uncompressedAssets.map(asset => ({
                url: asset.url,
                size: asset.transferSize,
                encoding: asset.responseHeaders?.find(h => 
                  h.name.toLowerCase() === 'content-encoding'
                )?.value || 'None',
              })),
            },
          };
        }
        
        module.exports = {
          audit,
          meta: {
            id: 'cdn-compression',
            title: 'CDN Compression',
            failureTitle: 'Text assets should be compressed',
            description: 'Compressing text assets reduces transfer size and improves loading performance.',
            requiredArtifacts: ['NetworkRecords'],
          },
        };
      `,
    },
  ],
};