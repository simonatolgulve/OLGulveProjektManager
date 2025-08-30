import express from 'express';
import LocalCDNManager from '../services/local-cdn-manager';
import { authenticateToken } from '../middleware/auth';

const router = express.Router();

// Initialize local CDN manager
const cdnManager = new LocalCDNManager({
  nginxCacheDir: '/tmp/nginx-cache',
  cdnBaseUrl: process.env.CDN_BASE_URL || 'http://localhost:8080',
  enableImageOptimization: true,
  enableCompression: true,
  analyticsEnabled: true
});

/**
 * GET /api/cdn-demo/test
 * Run comprehensive CDN functionality tests
 */
router.get('/test', async (req, res) => {
  try {
    console.log('Running CDN functionality tests...');
    
    const testResults = await cdnManager.runCDNTest();
    
    res.json({
      success: true,
      message: 'CDN tests completed',
      data: testResults,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('CDN test failed:', error);
    res.status(500).json({
      success: false,
      message: 'CDN test failed',
      error: error.message
    });
  }
});

/**
 * GET /api/cdn-demo/analytics
 * Get CDN performance analytics
 */
router.get('/analytics', async (req, res) => {
  try {
    const analytics = await cdnManager.getAnalytics();
    const performanceReport = cdnManager.generatePerformanceReport();
    
    res.json({
      success: true,
      data: {
        current: analytics,
        report: performanceReport
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Failed to get CDN analytics:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get CDN analytics',
      error: error.message
    });
  }
});

/**
 * POST /api/cdn-demo/optimize-image
 * Optimize an image through the CDN
 */
router.post('/optimize-image', async (req, res) => {
  try {
    const { imageUrl, width, height, quality, format } = req.body;
    
    if (!imageUrl) {
      return res.status(400).json({
        success: false,
        message: 'imageUrl is required'
      });
    }
    
    console.log(`Optimizing image: ${imageUrl}`);
    
    const result = await cdnManager.optimizeImage(imageUrl, {
      width: width ? parseInt(width) : undefined,
      height: height ? parseInt(height) : undefined,
      quality: quality ? parseInt(quality) : undefined,
      format: format || 'webp'
    });
    
    res.json({
      success: true,
      message: 'Image optimization completed',
      data: result,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Image optimization failed:', error);
    res.status(500).json({
      success: false,
      message: 'Image optimization failed',
      error: error.message
    });
  }
});

/**
 * POST /api/cdn-demo/serve-asset
 * Serve a static asset through the CDN
 */
router.post('/serve-asset', async (req, res) => {
  try {
    const { assetUrl } = req.body;
    
    if (!assetUrl) {
      return res.status(400).json({
        success: false,
        message: 'assetUrl is required'
      });
    }
    
    console.log(`Serving asset through CDN: ${assetUrl}`);
    
    const result = await cdnManager.serveStaticAsset(assetUrl);
    
    res.json({
      success: true,
      message: 'Asset served through CDN',
      data: result,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Asset serving failed:', error);
    res.status(500).json({
      success: false,
      message: 'Asset serving failed',
      error: error.message
    });
  }
});

/**
 * POST /api/cdn-demo/purge-cache
 * Purge CDN cache
 */
router.post('/purge-cache', authenticateToken, async (req, res) => {
  try {
    const { files, directories, everything } = req.body;
    
    console.log('Purging CDN cache...');
    
    const result = await cdnManager.purgeCache({
      files,
      directories,
      everything: everything === true
    });
    
    res.json({
      success: true,
      message: 'Cache purge completed',
      data: result,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Cache purge failed:', error);
    res.status(500).json({
      success: false,
      message: 'Cache purge failed',
      error: error.message
    });
  }
});

/**
 * POST /api/cdn-demo/warm-cache
 * Warm CDN cache with important URLs
 */
router.post('/warm-cache', authenticateToken, async (req, res) => {
  try {
    const { urls } = req.body;
    
    if (!urls || !Array.isArray(urls)) {
      return res.status(400).json({
        success: false,
        message: 'urls array is required'
      });
    }
    
    console.log(`Warming cache for ${urls.length} URLs...`);
    
    const result = await cdnManager.warmCache(urls);
    
    res.json({
      success: true,
      message: 'Cache warming completed',
      data: result,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Cache warming failed:', error);
    res.status(500).json({
      success: false,
      message: 'Cache warming failed',
      error: error.message
    });
  }
});

/**
 * GET /api/cdn-demo/demo-urls
 * Get sample URLs for testing CDN functionality
 */
router.get('/demo-urls', async (req, res) => {
  try {
    const demoUrls = {
      images: [
        '/images/logo.png',
        '/images/hero-image.jpg',
        '/images/project-thumbnail.jpg',
        '/static/images/icon-large.png'
      ],
      assets: [
        '/_next/static/css/main.css',
        '/_next/static/js/main.js',
        '/static/fonts/Inter-Regular.woff2',
        '/static/css/app.css'
      ],
      documents: [
        '/documents/sample-project.pdf',
        '/documents/floor-plan.pdf'
      ],
      pages: [
        '/',
        '/dashboard',
        '/projects',
        '/about'
      ]
    };
    
    // Generate optimization examples
    const optimizationExamples = [
      {
        description: 'Optimize logo for mobile',
        imageUrl: '/images/logo.png',
        parameters: { width: 150, format: 'webp', quality: 85 }
      },
      {
        description: 'Optimize hero image for desktop',
        imageUrl: '/images/hero-image.jpg',
        parameters: { width: 1920, format: 'webp', quality: 90 }
      },
      {
        description: 'Create thumbnail version',
        imageUrl: '/images/project-thumbnail.jpg',
        parameters: { width: 300, height: 200, format: 'avif', quality: 80 }
      }
    ];
    
    res.json({
      success: true,
      data: {
        urls: demoUrls,
        optimizationExamples,
        cdnBaseUrl: cdnManager['options'].cdnBaseUrl,
        features: {
          imageOptimization: true,
          staticAssetCaching: true,
          compression: true,
          cacheWarming: true,
          analytics: true
        }
      }
    });
  } catch (error) {
    console.error('Failed to get demo URLs:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get demo URLs',
      error: error.message
    });
  }
});

/**
 * GET /api/cdn-demo/status
 * Get CDN status and configuration
 */
router.get('/status', async (req, res) => {
  try {
    const status = {
      cdnActive: true,
      provider: 'Local CDN Simulation',
      baseUrl: cdnManager['options'].cdnBaseUrl,
      features: {
        imageOptimization: cdnManager['options'].enableImageOptimization,
        compression: cdnManager['options'].enableCompression,
        analytics: cdnManager['options'].analyticsEnabled,
        caching: true,
        edgeComputing: true
      },
      configuration: {
        nginxCacheDir: cdnManager['options'].nginxCacheDir,
        supportedImageFormats: ['webp', 'avif', 'jpeg', 'png'],
        maxImageDimensions: '3840x3840',
        compressionTypes: ['gzip', 'brotli'],
        cacheTTL: {
          static: '1 year',
          images: '30 days',
          html: '5 minutes',
          api: 'no-cache'
        }
      },
      simulatedFeatures: [
        'CloudFlare-like caching behavior',
        'Image optimization and format conversion',
        'Static asset minification',
        'Compression simulation',
        'Cache warming and purging',
        'Performance analytics',
        'Edge computing simulation'
      ]
    };
    
    res.json({
      success: true,
      data: status,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Failed to get CDN status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get CDN status',
      error: error.message
    });
  }
});

/**
 * GET /api/cdn-demo/performance-comparison
 * Compare performance with and without CDN
 */
router.get('/performance-comparison', async (req, res) => {
  try {
    // Simulate performance metrics comparison
    const comparison = {
      withoutCDN: {
        averageResponseTime: '850ms',
        cacheHitRate: '0%',
        bandwidth: '100%',
        imageLoadTime: '2.3s',
        totalPageSize: '2.5MB',
        compressionRatio: '0%'
      },
      withLocalCDN: {
        averageResponseTime: '280ms',
        cacheHitRate: '85.7%',
        bandwidth: '55%',
        imageLoadTime: '0.8s',
        totalPageSize: '1.2MB',
        compressionRatio: '52%'
      },
      improvements: {
        responseTimeReduction: '67%',
        bandwidthSaved: '45%',
        pageSizeReduction: '52%',
        imageLoadTimeReduction: '65%'
      },
      estimatedSavings: {
        monthlyCost: '$125',
        bandwidthCost: '$87',
        serverLoadReduction: '40%',
        userExperienceScore: '+35 points'
      }
    };
    
    res.json({
      success: true,
      data: comparison,
      note: 'These are simulated metrics demonstrating typical CDN benefits',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Failed to get performance comparison:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get performance comparison',
      error: error.message
    });
  }
});

export default router;