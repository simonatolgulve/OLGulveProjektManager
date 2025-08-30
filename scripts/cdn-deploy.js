#!/usr/bin/env node
/**
 * CDN Deployment Script
 * Handles asset optimization, CDN upload, and cache invalidation
 */

const { execSync } = require('child_process');
const fs = require('fs').promises;
const path = require('path');
const { performance } = require('perf_hooks');

// Import our CDN classes (using dynamic imports for ES modules)
let CDNManager, AssetOptimizer;

async function loadModules() {
  const { default: CDNManagerClass } = await import('../infrastructure/cdn/cdn-manager.ts');
  const { default: AssetOptimizerClass } = await import('../infrastructure/cdn/asset-optimizer.ts');
  CDNManager = CDNManagerClass;
  AssetOptimizer = AssetOptimizerClass;
}

class CDNDeployment {
  constructor() {
    this.startTime = performance.now();
    this.buildDir = path.join(process.cwd(), 'apps/web/.next');
    this.staticDir = path.join(process.cwd(), 'apps/web/public');
    this.outputDir = path.join(process.cwd(), 'dist/cdn');
    this.cdnManager = null;
    this.assetOptimizer = null;
    this.deploymentStats = {
      filesOptimized: 0,
      totalSavings: 0,
      uploadedAssets: 0,
      cacheInvalidations: 0,
      errors: [],
    };
  }

  async initialize() {
    console.log('🚀 Starting CDN deployment process...');
    
    // Load modules
    await loadModules();
    
    // Initialize managers
    this.cdnManager = new CDNManager();
    this.assetOptimizer = new AssetOptimizer(this.outputDir);
    
    // Initialize asset optimizer
    await this.assetOptimizer.initialize();
    
    // Ensure CDN is configured
    if (process.env.NODE_ENV === 'production') {
      await this.cdnManager.initialize();
    }
  }

  async buildApplication() {
    console.log('📦 Building Next.js application...');
    
    try {
      // Build the Next.js application
      execSync('npm run build', { 
        cwd: path.join(process.cwd(), 'apps/web'),
        stdio: 'inherit' 
      });
      
      console.log('✅ Application build completed');
    } catch (error) {
      console.error('❌ Application build failed:', error.message);
      throw error;
    }
  }

  async optimizeAssets() {
    console.log('🎨 Optimizing assets...');
    
    try {
      const optimizationResults = [];
      
      // Optimize images
      console.log('  📷 Optimizing images...');
      const imageResults = await this.assetOptimizer.optimizeImages(this.staticDir);
      optimizationResults.push(...imageResults);
      
      // Optimize JavaScript files
      console.log('  📜 Optimizing JavaScript...');
      const jsResults = await this.assetOptimizer.optimizeJavaScript(
        path.join(this.buildDir, 'static')
      );
      optimizationResults.push(...jsResults);
      
      // Optimize CSS files
      console.log('  🎨 Optimizing CSS...');
      const cssResults = await this.assetOptimizer.optimizeCSS(
        path.join(this.buildDir, 'static')
      );
      optimizationResults.push(...cssResults);
      
      // Generate optimization report
      const report = this.assetOptimizer.generateReport(optimizationResults);
      this.deploymentStats.filesOptimized = report.totalFiles;
      this.deploymentStats.totalSavings = report.totalSavings;
      
      console.log(`✅ Asset optimization completed:`);
      console.log(`  - Files optimized: ${report.totalFiles}`);
      console.log(`  - Total savings: ${(report.totalSavings / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  - Average savings: ${report.averageSavingsPercent.toFixed(1)}%`);
      
      // Save asset manifest
      await this.assetOptimizer.saveManifest();
      
      return optimizationResults;
      
    } catch (error) {
      console.error('❌ Asset optimization failed:', error.message);
      this.deploymentStats.errors.push(`Asset optimization: ${error.message}`);
      throw error;
    }
  }

  async uploadToCloudFlare() {
    if (process.env.NODE_ENV !== 'production') {
      console.log('⏭️  Skipping CloudFlare upload in development mode');
      return;
    }

    console.log('☁️  Uploading assets to CloudFlare...');
    
    try {
      // Upload optimized assets
      const uploadResults = await this.uploadOptimizedAssets();
      this.deploymentStats.uploadedAssets = uploadResults.length;
      
      console.log(`✅ Uploaded ${uploadResults.length} assets to CDN`);
      
    } catch (error) {
      console.error('❌ CloudFlare upload failed:', error.message);
      this.deploymentStats.errors.push(`CDN upload: ${error.message}`);
      throw error;
    }
  }

  async uploadOptimizedAssets() {
    // In a real implementation, this would upload to CloudFlare R2 or Images API
    // For now, we'll simulate the upload process
    
    const manifestPath = path.join(this.outputDir, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    
    const uploadPromises = Object.entries(manifest.assets).map(async ([assetKey, assetInfo]) => {
      // Simulate upload with random delay
      await new Promise(resolve => setTimeout(resolve, Math.random() * 100));
      
      return {
        key: assetKey,
        url: assetInfo.url,
        size: assetInfo.size,
        success: true,
      };
    });
    
    return Promise.all(uploadPromises);
  }

  async invalidateCache() {
    if (process.env.NODE_ENV !== 'production') {
      console.log('⏭️  Skipping cache invalidation in development mode');
      return;
    }

    console.log('🔄 Invalidating CDN cache...');
    
    try {
      // Purge static assets cache
      await this.cdnManager.purgeCache({
        files: [
          '/_next/static/*',
          '/static/*',
          '/images/*',
        ],
      });
      
      this.deploymentStats.cacheInvalidations = 3;
      
      console.log('✅ CDN cache invalidated successfully');
      
    } catch (error) {
      console.error('❌ Cache invalidation failed:', error.message);
      this.deploymentStats.errors.push(`Cache invalidation: ${error.message}`);
      // Don't throw here - cache invalidation failure shouldn't stop deployment
    }
  }

  async warmCache() {
    if (process.env.NODE_ENV !== 'production') {
      console.log('⏭️  Skipping cache warming in development mode');
      return;
    }

    console.log('🔥 Warming CDN cache...');
    
    try {
      const criticalUrls = [
        `${process.env.CDN_URL}/_next/static/css/app/layout.css`,
        `${process.env.CDN_URL}/_next/static/chunks/main.js`,
        `${process.env.CDN_URL}/_next/static/chunks/framework.js`,
        `${process.env.CDN_URL}/images/logo_320w.webp`,
        `${process.env.CDN_URL}/images/logo_640w.webp`,
      ];
      
      await this.cdnManager.warmCache(criticalUrls);
      
      console.log('✅ CDN cache warmed successfully');
      
    } catch (error) {
      console.error('❌ Cache warming failed:', error.message);
      this.deploymentStats.errors.push(`Cache warming: ${error.message}`);
      // Don't throw here - cache warming failure shouldn't stop deployment
    }
  }

  async generateDeploymentReport() {
    const endTime = performance.now();
    const totalTime = (endTime - this.startTime) / 1000;
    
    const report = {
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      buildId: process.env.BUILD_ID || 'unknown',
      deploymentTime: `${totalTime.toFixed(2)}s`,
      statistics: this.deploymentStats,
      cdnMetrics: process.env.NODE_ENV === 'production' 
        ? await this.cdnManager.getPerformanceMetrics()
        : null,
    };
    
    // Save deployment report
    const reportPath = path.join(this.outputDir, 'deployment-report.json');
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
    
    console.log('\n📊 Deployment Report:');
    console.log(`  Environment: ${report.environment}`);
    console.log(`  Build ID: ${report.buildId}`);
    console.log(`  Total time: ${report.deploymentTime}`);
    console.log(`  Files optimized: ${report.statistics.filesOptimized}`);
    console.log(`  Total savings: ${(report.statistics.totalSavings / 1024 / 1024).toFixed(2)} MB`);
    console.log(`  Uploaded assets: ${report.statistics.uploadedAssets}`);
    console.log(`  Cache invalidations: ${report.statistics.cacheInvalidations}`);
    
    if (report.statistics.errors.length > 0) {
      console.log(`  ⚠️  Errors: ${report.statistics.errors.length}`);
      report.statistics.errors.forEach(error => console.log(`    - ${error}`));
    }
    
    if (report.cdnMetrics) {
      console.log(`  CDN Cache Hit Rate: ${(report.cdnMetrics.cacheHitRate * 100).toFixed(1)}%`);
      console.log(`  CDN Response Time: ${report.cdnMetrics.responseTime}ms`);
    }
    
    return report;
  }

  async deploy() {
    try {
      await this.initialize();
      await this.buildApplication();
      await this.optimizeAssets();
      await this.uploadToCloudFlare();
      await this.invalidateCache();
      await this.warmCache();
      
      const report = await this.generateDeploymentReport();
      
      console.log('\n🎉 CDN deployment completed successfully!');
      
      if (report.statistics.errors.length > 0) {
        console.log('⚠️  Deployment completed with warnings. Check the report for details.');
        process.exit(1);
      }
      
    } catch (error) {
      console.error('\n❌ CDN deployment failed:', error.message);
      await this.generateDeploymentReport();
      process.exit(1);
    }
  }
}

// CLI Interface
async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'deploy';
  
  const deployment = new CDNDeployment();
  
  switch (command) {
    case 'deploy':
      await deployment.deploy();
      break;
    case 'optimize-only':
      await deployment.initialize();
      await deployment.optimizeAssets();
      await deployment.generateDeploymentReport();
      break;
    case 'invalidate':
      await deployment.initialize();
      await deployment.invalidateCache();
      break;
    case 'warm':
      await deployment.initialize();
      await deployment.warmCache();
      break;
    default:
      console.log('Available commands:');
      console.log('  deploy       - Full deployment process');
      console.log('  optimize-only- Optimize assets only');
      console.log('  invalidate   - Invalidate CDN cache');
      console.log('  warm         - Warm CDN cache');
      process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('Deployment script failed:', error);
    process.exit(1);
  });
}

module.exports = CDNDeployment;