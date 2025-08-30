/**
 * Asset Optimizer - Complete asset optimization pipeline
 * Handles image optimization, WebP conversion, JS/CSS minification, and CDN uploads
 */
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { glob } from 'glob';
import { minify } from 'terser';
import CleanCSS from 'clean-css';
import imagemin from 'imagemin';
import imageminWebp from 'imagemin-webp';
import imageminAvif from 'imagemin-avif';
import { performance } from 'perf_hooks';
import { createHash } from 'crypto';

export interface OptimizationResult {
  originalSize: number;
  optimizedSize: number;
  savings: number;
  savingsPercent: number;
  formats: string[];
  outputFiles: string[];
  processingTime: number;
}

export interface AssetManifest {
  version: string;
  timestamp: string;
  assets: {
    [key: string]: {
      url: string;
      hash: string;
      size: number;
      optimizations: string[];
      variants?: {
        [format: string]: {
          url: string;
          size: number;
          hash: string;
        };
      };
    };
  };
}

export class AssetOptimizer {
  private outputDir: string;
  private cdnBaseUrl: string;
  private manifest: AssetManifest;

  constructor(outputDir = './dist/optimized', cdnBaseUrl = process.env.CDN_URL || 'https://cdn.olgulve.com') {
    this.outputDir = outputDir;
    this.cdnBaseUrl = cdnBaseUrl;
    this.manifest = {
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      assets: {},
    };
  }

  /**
   * Initialize optimizer and create output directories
   */
  async initialize(): Promise<void> {
    console.log('Initializing Asset Optimizer...');
    
    try {
      await fs.mkdir(this.outputDir, { recursive: true });
      await fs.mkdir(path.join(this.outputDir, 'images'), { recursive: true });
      await fs.mkdir(path.join(this.outputDir, 'css'), { recursive: true });
      await fs.mkdir(path.join(this.outputDir, 'js'), { recursive: true });
      
      console.log('✓ Asset optimizer initialized');
    } catch (error) {
      console.error('Failed to initialize asset optimizer:', error);
      throw error;
    }
  }

  /**
   * Optimize all images in a directory
   */
  async optimizeImages(inputDir: string, patterns = ['**/*.{jpg,jpeg,png,gif,svg}']): Promise<OptimizationResult[]> {
    console.log(`Optimizing images in: ${inputDir}`);
    const startTime = performance.now();
    const results: OptimizationResult[] = [];

    try {
      const imageFiles = await this.findFiles(inputDir, patterns);
      console.log(`Found ${imageFiles.length} image files to optimize`);

      for (const imagePath of imageFiles) {
        const result = await this.optimizeSingleImage(imagePath);
        results.push(result);
      }

      const endTime = performance.now();
      const totalTime = endTime - startTime;

      console.log(`✓ Optimized ${imageFiles.length} images in ${(totalTime / 1000).toFixed(2)}s`);
      return results;
    } catch (error) {
      console.error('Image optimization failed:', error);
      throw error;
    }
  }

  /**
   * Optimize a single image file
   */
  private async optimizeSingleImage(imagePath: string): Promise<OptimizationResult> {
    const startTime = performance.now();
    const originalBuffer = await fs.readFile(imagePath);
    const originalSize = originalBuffer.length;
    const relativePath = path.relative(process.cwd(), imagePath);
    const outputFiles: string[] = [];
    const formats: string[] = [];

    try {
      const image = sharp(originalBuffer);
      const metadata = await image.metadata();
      const basename = path.parse(imagePath).name;
      const outputDir = path.join(this.outputDir, 'images');

      // Define responsive sizes based on image dimensions
      const sizes = this.getResponsiveSizes(metadata.width || 1920);
      
      let totalOptimizedSize = 0;

      // Generate WebP variants
      for (const width of sizes) {
        if (metadata.width && width > metadata.width) continue;

        // WebP format
        const webpBuffer = await image
          .clone()
          .resize(width, null, { withoutEnlargement: true })
          .webp({ quality: 85, effort: 6 })
          .toBuffer();

        const webpPath = path.join(outputDir, `${basename}_${width}w.webp`);
        await fs.writeFile(webpPath, webpBuffer);
        outputFiles.push(webpPath);
        formats.push('webp');
        totalOptimizedSize += webpBuffer.length;

        // AVIF format (smaller, newer format)
        try {
          const avifBuffer = await image
            .clone()
            .resize(width, null, { withoutEnlargement: true })
            .avif({ quality: 80, effort: 9 })
            .toBuffer();

          const avifPath = path.join(outputDir, `${basename}_${width}w.avif`);
          await fs.writeFile(avifPath, avifBuffer);
          outputFiles.push(avifPath);
          formats.push('avif');
          totalOptimizedSize += avifBuffer.length;
        } catch (avifError) {
          console.warn(`AVIF conversion failed for ${basename}_${width}w:`, avifError.message);
        }

        // Optimized original format
        let optimizedBuffer: Buffer;
        switch (metadata.format) {
          case 'jpeg':
            optimizedBuffer = await image
              .clone()
              .resize(width, null, { withoutEnlargement: true })
              .jpeg({ quality: 90, progressive: true, mozjpeg: true })
              .toBuffer();
            break;
          case 'png':
            optimizedBuffer = await image
              .clone()
              .resize(width, null, { withoutEnlargement: true })
              .png({ quality: 90, compressionLevel: 9, progressive: true })
              .toBuffer();
            break;
          default:
            optimizedBuffer = await image
              .clone()
              .resize(width, null, { withoutEnlargement: true })
              .toBuffer();
        }

        const originalFormatPath = path.join(outputDir, `${basename}_${width}w.${metadata.format}`);
        await fs.writeFile(originalFormatPath, optimizedBuffer);
        outputFiles.push(originalFormatPath);
        formats.push(metadata.format || 'unknown');
        totalOptimizedSize += optimizedBuffer.length;

        // Add to manifest
        const hash = createHash('sha256').update(optimizedBuffer).digest('hex').slice(0, 8);
        const assetKey = `images/${basename}_${width}w.${metadata.format}`;
        this.manifest.assets[assetKey] = {
          url: `${this.cdnBaseUrl}/${assetKey}`,
          hash,
          size: optimizedBuffer.length,
          optimizations: ['resize', 'compress'],
          variants: {
            webp: {
              url: `${this.cdnBaseUrl}/images/${basename}_${width}w.webp`,
              size: webpBuffer.length,
              hash: createHash('sha256').update(webpBuffer).digest('hex').slice(0, 8),
            },
          },
        };
      }

      const endTime = performance.now();
      const processingTime = endTime - startTime;
      const savings = originalSize - totalOptimizedSize;
      const savingsPercent = (savings / originalSize) * 100;

      console.log(`✓ Optimized ${relativePath}: ${(savingsPercent).toFixed(1)}% savings`);

      return {
        originalSize,
        optimizedSize: totalOptimizedSize,
        savings,
        savingsPercent,
        formats: [...new Set(formats)], // Remove duplicates
        outputFiles,
        processingTime,
      };

    } catch (error) {
      console.error(`Failed to optimize ${relativePath}:`, error);
      throw error;
    }
  }

  /**
   * Get responsive sizes based on image width
   */
  private getResponsiveSizes(originalWidth: number): number[] {
    const standardSizes = [320, 640, 768, 1024, 1280, 1600, 1920];
    return standardSizes.filter(size => size <= originalWidth);
  }

  /**
   * Optimize JavaScript files
   */
  async optimizeJavaScript(inputDir: string, patterns = ['**/*.js', '!**/*.min.js']): Promise<OptimizationResult[]> {
    console.log(`Optimizing JavaScript in: ${inputDir}`);
    const startTime = performance.now();
    const results: OptimizationResult[] = [];

    try {
      const jsFiles = await this.findFiles(inputDir, patterns);
      console.log(`Found ${jsFiles.length} JavaScript files to optimize`);

      for (const jsPath of jsFiles) {
        const result = await this.optimizeSingleJS(jsPath);
        results.push(result);
      }

      const endTime = performance.now();
      const totalTime = endTime - startTime;

      console.log(`✓ Optimized ${jsFiles.length} JavaScript files in ${(totalTime / 1000).toFixed(2)}s`);
      return results;
    } catch (error) {
      console.error('JavaScript optimization failed:', error);
      throw error;
    }
  }

  /**
   * Optimize a single JavaScript file
   */
  private async optimizeSingleJS(jsPath: string): Promise<OptimizationResult> {
    const startTime = performance.now();
    const originalContent = await fs.readFile(jsPath, 'utf8');
    const originalSize = Buffer.byteLength(originalContent, 'utf8');
    const relativePath = path.relative(process.cwd(), jsPath);

    try {
      const minified = await minify(originalContent, {
        compress: {
          drop_console: process.env.NODE_ENV === 'production',
          drop_debugger: true,
          pure_funcs: ['console.log', 'console.info', 'console.debug'],
          passes: 3,
        },
        mangle: {
          toplevel: true,
          safari10: true,
        },
        format: {
          comments: false,
        },
        sourceMap: {
          filename: path.basename(jsPath),
          url: `${path.basename(jsPath)}.map`,
        },
      });

      if (!minified.code) {
        throw new Error('Minification produced no output');
      }

      const optimizedSize = Buffer.byteLength(minified.code, 'utf8');
      const savings = originalSize - optimizedSize;
      const savingsPercent = (savings / originalSize) * 100;

      // Write optimized file
      const basename = path.parse(jsPath).name;
      const outputPath = path.join(this.outputDir, 'js', `${basename}.min.js`);
      await fs.writeFile(outputPath, minified.code);
      
      // Write source map if available
      if (minified.map) {
        await fs.writeFile(`${outputPath}.map`, minified.map.toString());
      }

      const endTime = performance.now();
      const processingTime = endTime - startTime;

      // Add to manifest
      const hash = createHash('sha256').update(minified.code).digest('hex').slice(0, 8);
      const assetKey = `js/${basename}.min.js`;
      this.manifest.assets[assetKey] = {
        url: `${this.cdnBaseUrl}/${assetKey}`,
        hash,
        size: optimizedSize,
        optimizations: ['minify', 'compress', 'mangle'],
      };

      console.log(`✓ Optimized ${relativePath}: ${savingsPercent.toFixed(1)}% savings`);

      return {
        originalSize,
        optimizedSize,
        savings,
        savingsPercent,
        formats: ['js'],
        outputFiles: [outputPath],
        processingTime,
      };

    } catch (error) {
      console.error(`Failed to optimize ${relativePath}:`, error);
      throw error;
    }
  }

  /**
   * Optimize CSS files
   */
  async optimizeCSS(inputDir: string, patterns = ['**/*.css', '!**/*.min.css']): Promise<OptimizationResult[]> {
    console.log(`Optimizing CSS in: ${inputDir}`);
    const startTime = performance.now();
    const results: OptimizationResult[] = [];

    try {
      const cssFiles = await this.findFiles(inputDir, patterns);
      console.log(`Found ${cssFiles.length} CSS files to optimize`);

      for (const cssPath of cssFiles) {
        const result = await this.optimizeSingleCSS(cssPath);
        results.push(result);
      }

      const endTime = performance.now();
      const totalTime = endTime - startTime;

      console.log(`✓ Optimized ${cssFiles.length} CSS files in ${(totalTime / 1000).toFixed(2)}s`);
      return results;
    } catch (error) {
      console.error('CSS optimization failed:', error);
      throw error;
    }
  }

  /**
   * Optimize a single CSS file
   */
  private async optimizeSingleCSS(cssPath: string): Promise<OptimizationResult> {
    const startTime = performance.now();
    const originalContent = await fs.readFile(cssPath, 'utf8');
    const originalSize = Buffer.byteLength(originalContent, 'utf8');
    const relativePath = path.relative(process.cwd(), cssPath);

    try {
      const cleancss = new CleanCSS({
        level: 2, // Advanced optimizations
        returnPromise: true,
        sourceMap: true,
        inline: ['remote'],
        rebase: true,
      });

      const result = await cleancss.minify(originalContent);
      
      if (result.errors.length > 0) {
        console.warn(`CSS optimization warnings for ${relativePath}:`, result.errors);
      }

      const optimizedContent = result.styles;
      const optimizedSize = Buffer.byteLength(optimizedContent, 'utf8');
      const savings = originalSize - optimizedSize;
      const savingsPercent = (savings / originalSize) * 100;

      // Write optimized file
      const basename = path.parse(cssPath).name;
      const outputPath = path.join(this.outputDir, 'css', `${basename}.min.css`);
      await fs.writeFile(outputPath, optimizedContent);
      
      // Write source map if available
      if (result.sourceMap) {
        await fs.writeFile(`${outputPath}.map`, result.sourceMap.toString());
      }

      const endTime = performance.now();
      const processingTime = endTime - startTime;

      // Add to manifest
      const hash = createHash('sha256').update(optimizedContent).digest('hex').slice(0, 8);
      const assetKey = `css/${basename}.min.css`;
      this.manifest.assets[assetKey] = {
        url: `${this.cdnBaseUrl}/${assetKey}`,
        hash,
        size: optimizedSize,
        optimizations: ['minify', 'optimize', 'compress'],
      };

      console.log(`✓ Optimized ${relativePath}: ${savingsPercent.toFixed(1)}% savings`);

      return {
        originalSize,
        optimizedSize,
        savings,
        savingsPercent,
        formats: ['css'],
        outputFiles: [outputPath],
        processingTime,
      };

    } catch (error) {
      console.error(`Failed to optimize ${relativePath}:`, error);
      throw error;
    }
  }

  /**
   * Generate responsive image HTML
   */
  generateResponsiveImageHTML(imageName: string, alt: string, className?: string): string {
    const imageAssets = Object.entries(this.manifest.assets)
      .filter(([key]) => key.startsWith('images/') && key.includes(imageName))
      .sort((a, b) => {
        const aWidth = parseInt(a[0].match(/_(\d+)w\./)?.[1] || '0');
        const bWidth = parseInt(b[0].match(/_(\d+)w\./)?.[1] || '0');
        return aWidth - bWidth;
      });

    if (imageAssets.length === 0) {
      console.warn(`No optimized images found for: ${imageName}`);
      return `<img src="${imageName}" alt="${alt}" ${className ? `class="${className}"` : ''} />`;
    }

    const srcset = imageAssets
      .map(([key, asset]) => {
        const width = key.match(/_(\d+)w\./)?.[1];
        return `${asset.url} ${width}w`;
      })
      .join(', ');

    const webpSrcset = imageAssets
      .map(([key, asset]) => {
        const width = key.match(/_(\d+)w\./)?.[1];
        return asset.variants?.webp ? `${asset.variants.webp.url} ${width}w` : null;
      })
      .filter(Boolean)
      .join(', ');

    const avifSrcset = imageAssets
      .map(([key, asset]) => {
        const width = key.match(/_(\d+)w\./)?.[1];
        return asset.variants?.avif ? `${asset.variants.avif.url} ${width}w` : null;
      })
      .filter(Boolean)
      .join(', ');

    const defaultSrc = imageAssets[Math.floor(imageAssets.length / 2)][1].url;

    return `
<picture ${className ? `class="${className}"` : ''}>
  ${avifSrcset ? `<source srcset="${avifSrcset}" sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw" type="image/avif">` : ''}
  ${webpSrcset ? `<source srcset="${webpSrcset}" sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw" type="image/webp">` : ''}
  <img src="${defaultSrc}" 
       srcset="${srcset}" 
       sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
       alt="${alt}"
       loading="lazy"
       decoding="async">
</picture>`.trim();
  }

  /**
   * Save asset manifest
   */
  async saveManifest(): Promise<void> {
    const manifestPath = path.join(this.outputDir, 'manifest.json');
    await fs.writeFile(manifestPath, JSON.stringify(this.manifest, null, 2));
    console.log(`✓ Asset manifest saved: ${manifestPath}`);
  }

  /**
   * Generate optimization report
   */
  generateReport(results: OptimizationResult[]): {
    totalFiles: number;
    totalOriginalSize: number;
    totalOptimizedSize: number;
    totalSavings: number;
    averageSavingsPercent: number;
    processingTime: number;
  } {
    const totalFiles = results.length;
    const totalOriginalSize = results.reduce((sum, r) => sum + r.originalSize, 0);
    const totalOptimizedSize = results.reduce((sum, r) => sum + r.optimizedSize, 0);
    const totalSavings = totalOriginalSize - totalOptimizedSize;
    const averageSavingsPercent = results.reduce((sum, r) => sum + r.savingsPercent, 0) / totalFiles;
    const processingTime = results.reduce((sum, r) => sum + r.processingTime, 0);

    return {
      totalFiles,
      totalOriginalSize,
      totalOptimizedSize,
      totalSavings,
      averageSavingsPercent,
      processingTime,
    };
  }

  /**
   * Find files matching patterns
   */
  private async findFiles(baseDir: string, patterns: string[]): Promise<string[]> {
    const allFiles: string[] = [];
    
    for (const pattern of patterns) {
      const files = await glob(pattern, { 
        cwd: baseDir, 
        absolute: true,
        ignore: ['node_modules/**', '.git/**', 'dist/**', '.next/**'],
      });
      allFiles.push(...files);
    }
    
    return [...new Set(allFiles)]; // Remove duplicates
  }
}

export default AssetOptimizer;