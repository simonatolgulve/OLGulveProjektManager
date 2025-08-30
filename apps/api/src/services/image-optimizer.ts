// Image Optimization Service with WebP/AVIF Conversion
// Production-ready image processing pipeline

import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { redisClient } from '../lib/redis';
import { minioClient, MINIO_BUCKET } from '../lib/minio';

interface ImageOptimizationOptions {
  quality?: number;
  width?: number;
  height?: number;
  format?: 'webp' | 'avif' | 'jpeg' | 'png' | 'auto';
  fit?: 'cover' | 'contain' | 'fill' | 'inside' | 'outside';
  position?: string;
  background?: string;
  blur?: number;
  sharpen?: boolean;
  grayscale?: boolean;
  progressive?: boolean;
  stripMetadata?: boolean;
}

interface OptimizedImage {
  originalSize: number;
  optimizedSize: number;
  format: string;
  dimensions: { width: number; height: number };
  compressionRatio: number;
  url: string;
  cacheDuration: number;
}

export class ImageOptimizer {
  private cacheDir: string;
  private cacheTTL: number = 86400 * 30; // 30 days
  private maxConcurrent: number = 5;
  private processingQueue: Map<string, Promise<OptimizedImage>> = new Map();

  // Responsive image breakpoints
  private readonly breakpoints = [
    { name: 'mobile', width: 320, quality: 85 },
    { name: 'mobile-2x', width: 640, quality: 85 },
    { name: 'tablet', width: 768, quality: 85 },
    { name: 'tablet-2x', width: 1536, quality: 85 },
    { name: 'desktop', width: 1920, quality: 90 },
    { name: 'desktop-2x', width: 3840, quality: 90 }
  ];

  // Format-specific quality settings
  private readonly formatQuality = {
    webp: { min: 75, max: 95, default: 85 },
    avif: { min: 50, max: 90, default: 65 },
    jpeg: { min: 70, max: 95, default: 85 },
    png: { min: 80, max: 100, default: 95 }
  };

  constructor() {
    this.cacheDir = process.env.IMAGE_CACHE_DIR || '/tmp/image-cache';
    this.ensureCacheDir();
  }

  private async ensureCacheDir() {
    try {
      await fs.access(this.cacheDir);
    } catch {
      await fs.mkdir(this.cacheDir, { recursive: true });
    }
  }

  // Main optimization function
  async optimizeImage(
    inputPath: string | Buffer,
    options: ImageOptimizationOptions = {}
  ): Promise<OptimizedImage> {
    const cacheKey = this.generateCacheKey(inputPath, options);
    
    // Check if already processing
    if (this.processingQueue.has(cacheKey)) {
      return this.processingQueue.get(cacheKey)!;
    }

    // Check cache
    const cached = await this.getCachedImage(cacheKey);
    if (cached) {
      return cached;
    }

    // Process image
    const processingPromise = this.processImage(inputPath, options, cacheKey);
    this.processingQueue.set(cacheKey, processingPromise);

    try {
      const result = await processingPromise;
      this.processingQueue.delete(cacheKey);
      return result;
    } catch (error) {
      this.processingQueue.delete(cacheKey);
      throw error;
    }
  }

  private async processImage(
    inputPath: string | Buffer,
    options: ImageOptimizationOptions,
    cacheKey: string
  ): Promise<OptimizedImage> {
    const startTime = Date.now();
    
    // Load image
    let pipeline = sharp(inputPath);
    const metadata = await pipeline.metadata();
    const originalSize = metadata.size || 0;

    // Determine output format
    const outputFormat = this.determineOutputFormat(options.format, metadata.format);
    
    // Apply transformations
    pipeline = this.applyTransformations(pipeline, options, metadata);

    // Apply format-specific optimizations
    pipeline = this.applyFormatOptimizations(pipeline, outputFormat, options.quality);

    // Strip metadata if requested
    if (options.stripMetadata !== false) {
      pipeline = pipeline.withMetadata({
        orientation: metadata.orientation // Preserve orientation
      });
    }

    // Convert to buffer
    const outputBuffer = await pipeline.toBuffer();
    const outputMetadata = await sharp(outputBuffer).metadata();

    // Save to cache and storage
    const url = await this.saveOptimizedImage(outputBuffer, outputFormat, cacheKey);

    // Record metrics
    const processingTime = Date.now() - startTime;
    await this.recordMetrics({
      originalSize,
      optimizedSize: outputBuffer.length,
      format: outputFormat,
      processingTime,
      compressionRatio: originalSize / outputBuffer.length
    });

    const result: OptimizedImage = {
      originalSize,
      optimizedSize: outputBuffer.length,
      format: outputFormat,
      dimensions: {
        width: outputMetadata.width!,
        height: outputMetadata.height!
      },
      compressionRatio: originalSize / outputBuffer.length,
      url,
      cacheDuration: this.cacheTTL
    };

    // Cache result
    await this.cacheImage(cacheKey, result);

    return result;
  }

  private determineOutputFormat(
    requestedFormat: string | undefined,
    inputFormat: string | undefined
  ): string {
    if (requestedFormat && requestedFormat !== 'auto') {
      return requestedFormat;
    }

    // Auto-select best format based on support and efficiency
    const supportsWebP = this.clientSupportsWebP();
    const supportsAvif = this.clientSupportsAvif();

    if (supportsAvif) {
      return 'avif'; // Best compression
    } else if (supportsWebP) {
      return 'webp'; // Good compression, wide support
    } else if (inputFormat === 'png' || inputFormat === 'gif') {
      return 'png'; // Preserve transparency
    } else {
      return 'jpeg'; // Fallback
    }
  }

  private applyTransformations(
    pipeline: sharp.Sharp,
    options: ImageOptimizationOptions,
    metadata: sharp.Metadata
  ): sharp.Sharp {
    // Resize if dimensions provided
    if (options.width || options.height) {
      pipeline = pipeline.resize({
        width: options.width,
        height: options.height,
        fit: options.fit || 'inside',
        position: options.position || 'center',
        background: options.background || { r: 255, g: 255, b: 255, alpha: 0 },
        withoutEnlargement: true
      });
    }

    // Apply blur
    if (options.blur) {
      pipeline = pipeline.blur(options.blur);
    }

    // Apply sharpening
    if (options.sharpen) {
      pipeline = pipeline.sharpen();
    }

    // Convert to grayscale
    if (options.grayscale) {
      pipeline = pipeline.grayscale();
    }

    // Auto-rotate based on EXIF orientation
    pipeline = pipeline.rotate();

    return pipeline;
  }

  private applyFormatOptimizations(
    pipeline: sharp.Sharp,
    format: string,
    requestedQuality?: number
  ): sharp.Sharp {
    const qualitySettings = this.formatQuality[format as keyof typeof this.formatQuality];
    const quality = requestedQuality || qualitySettings?.default || 85;

    switch (format) {
      case 'webp':
        return pipeline.webp({
          quality: Math.min(Math.max(quality, qualitySettings.min), qualitySettings.max),
          alphaQuality: 100,
          lossless: false,
          nearLossless: false,
          smartSubsample: true,
          effort: 4 // Balance between speed and compression
        });

      case 'avif':
        return pipeline.avif({
          quality: Math.min(Math.max(quality, qualitySettings.min), qualitySettings.max),
          lossless: false,
          effort: 4,
          chromaSubsampling: '4:2:0'
        });

      case 'jpeg':
        return pipeline.jpeg({
          quality: Math.min(Math.max(quality, qualitySettings.min), qualitySettings.max),
          progressive: true,
          optimizeScans: true,
          mozjpeg: true,
          trellisQuantisation: true,
          overshootDeringing: true
        });

      case 'png':
        return pipeline.png({
          quality: Math.min(Math.max(quality, qualitySettings.min), qualitySettings.max),
          progressive: true,
          compressionLevel: 9,
          adaptiveFiltering: true,
          palette: true
        });

      default:
        return pipeline;
    }
  }

  // Generate responsive image set
  async generateResponsiveSet(
    inputPath: string | Buffer,
    baseOptions: ImageOptimizationOptions = {}
  ): Promise<Record<string, OptimizedImage>> {
    const results: Record<string, OptimizedImage> = {};
    
    // Process each breakpoint in parallel
    const promises = this.breakpoints.map(async (breakpoint) => {
      const options = {
        ...baseOptions,
        width: breakpoint.width,
        quality: breakpoint.quality
      };
      
      const optimized = await this.optimizeImage(inputPath, options);
      results[breakpoint.name] = optimized;
    });

    await Promise.all(promises);
    return results;
  }

  // Batch optimization for multiple images
  async batchOptimize(
    images: Array<{ path: string | Buffer; options?: ImageOptimizationOptions }>,
    concurrency: number = this.maxConcurrent
  ): Promise<OptimizedImage[]> {
    const results: OptimizedImage[] = [];
    const queue = [...images];
    const processing: Promise<void>[] = [];

    while (queue.length > 0 || processing.length > 0) {
      // Start new processes up to concurrency limit
      while (processing.length < concurrency && queue.length > 0) {
        const image = queue.shift()!;
        const promise = this.optimizeImage(image.path, image.options)
          .then(result => {
            results.push(result);
          })
          .catch(error => {
            console.error('Image optimization failed:', error);
            // Continue processing other images
          });
        
        processing.push(promise);
      }

      // Wait for at least one to complete
      if (processing.length > 0) {
        await Promise.race(processing);
        // Remove completed promises
        for (let i = processing.length - 1; i >= 0; i--) {
          if (await this.isPromiseResolved(processing[i])) {
            processing.splice(i, 1);
          }
        }
      }
    }

    return results;
  }

  private async isPromiseResolved(promise: Promise<any>): Promise<boolean> {
    return Promise.race([
      promise.then(() => true),
      Promise.resolve(false)
    ]);
  }

  // Smart lazy loading with placeholder generation
  async generatePlaceholder(
    inputPath: string | Buffer,
    type: 'blur' | 'lqip' | 'sqip' = 'blur'
  ): Promise<string> {
    let pipeline = sharp(inputPath);

    switch (type) {
      case 'blur':
        // Low quality blurred placeholder
        pipeline = pipeline
          .resize(20, 20, { fit: 'inside' })
          .blur(5)
          .jpeg({ quality: 20 });
        break;

      case 'lqip':
        // Low Quality Image Placeholder
        pipeline = pipeline
          .resize(64, 64, { fit: 'inside' })
          .jpeg({ quality: 30 });
        break;

      case 'sqip':
        // SVG-based placeholder (simplified)
        pipeline = pipeline
          .resize(256, 256, { fit: 'inside' })
          .blur(1);
        break;
    }

    const buffer = await pipeline.toBuffer();
    return `data:image/jpeg;base64,${buffer.toString('base64')}`;
  }

  // Cache management
  private generateCacheKey(
    input: string | Buffer,
    options: ImageOptimizationOptions
  ): string {
    const inputHash = typeof input === 'string' 
      ? input 
      : crypto.createHash('md5').update(input).digest('hex');
    
    const optionsHash = crypto.createHash('md5')
      .update(JSON.stringify(options))
      .digest('hex');
    
    return `img:${inputHash}:${optionsHash}`;
  }

  private async getCachedImage(cacheKey: string): Promise<OptimizedImage | null> {
    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (error) {
      console.error('Cache retrieval error:', error);
    }
    return null;
  }

  private async cacheImage(cacheKey: string, image: OptimizedImage): Promise<void> {
    try {
      await redisClient.setex(
        cacheKey,
        this.cacheTTL,
        JSON.stringify(image)
      );
    } catch (error) {
      console.error('Cache storage error:', error);
    }
  }

  private async saveOptimizedImage(
    buffer: Buffer,
    format: string,
    cacheKey: string
  ): Promise<string> {
    const filename = `${cacheKey}.${format}`;
    const objectName = `optimized/${filename}`;

    // Save to MinIO
    await minioClient.putObject(
      MINIO_BUCKET,
      objectName,
      buffer,
      buffer.length,
      {
        'Content-Type': `image/${format}`,
        'Cache-Control': `public, max-age=${this.cacheTTL}`,
        'x-amz-acl': 'public-read'
      }
    );

    // Return CDN URL
    return `${process.env.CDN_URL || process.env.MINIO_ENDPOINT}/${MINIO_BUCKET}/${objectName}`;
  }

  // Client support detection (would be done client-side in practice)
  private clientSupportsWebP(): boolean {
    // In a real implementation, this would check Accept headers
    return true;
  }

  private clientSupportsAvif(): boolean {
    // In a real implementation, this would check Accept headers
    return false; // Conservative default
  }

  // Metrics recording
  private async recordMetrics(metrics: {
    originalSize: number;
    optimizedSize: number;
    format: string;
    processingTime: number;
    compressionRatio: number;
  }): Promise<void> {
    try {
      // Record to database
      await prisma.imageOptimizationMetric.create({
        data: {
          originalSize: metrics.originalSize,
          optimizedSize: metrics.optimizedSize,
          format: metrics.format,
          processingTimeMs: metrics.processingTime,
          compressionRatio: metrics.compressionRatio,
          timestamp: new Date()
        }
      });

      // Update Redis metrics
      const key = `metrics:image-optimization:${new Date().toISOString().split('T')[0]}`;
      await redisClient.hincrby(key, 'total', 1);
      await redisClient.hincrby(key, 'totalSaved', metrics.originalSize - metrics.optimizedSize);
      await redisClient.hincrby(key, `format:${metrics.format}`, 1);
      await redisClient.expire(key, 86400 * 7); // Keep for 7 days
    } catch (error) {
      console.error('Failed to record metrics:', error);
    }
  }

  // Cleanup old cache
  async cleanupCache(maxAge: number = 86400 * 30): Promise<void> {
    const now = Date.now();
    const files = await fs.readdir(this.cacheDir);
    
    for (const file of files) {
      const filePath = path.join(this.cacheDir, file);
      const stats = await fs.stat(filePath);
      
      if (now - stats.mtimeMs > maxAge * 1000) {
        await fs.unlink(filePath);
      }
    }
  }
}

export const imageOptimizer = new ImageOptimizer();