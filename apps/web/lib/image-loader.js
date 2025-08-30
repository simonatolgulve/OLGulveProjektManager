/**
 * Custom Image Loader for CDN Integration
 * Optimizes images with responsive variants and modern formats
 */

const CDN_URL = process.env.CDN_URL || 'https://cdn.olgulve.com';

/**
 * Custom image loader that generates CDN URLs with optimization parameters
 */
export default function imageLoader({ src, width, quality }) {
  // Handle external URLs - pass through unchanged
  if (src.startsWith('http') && !src.includes(CDN_URL)) {
    return src;
  }
  
  // Remove leading slash if present
  const cleanSrc = src.startsWith('/') ? src.slice(1) : src;
  
  // Build CDN URL with optimization parameters
  const params = new URLSearchParams({
    w: width.toString(),
    q: (quality || 85).toString(),
    f: 'auto', // Automatic format selection (WebP/AVIF)
    fit: 'cover',
    dpr: typeof window !== 'undefined' && window.devicePixelRatio > 1 ? '2' : '1',
  });
  
  // Use CloudFlare Image Resizing if available
  if (process.env.CLOUDFLARE_IMAGE_RESIZING === 'true') {
    return `${CDN_URL}/cdn-cgi/image/${params.toString()}/${cleanSrc}`;
  }
  
  // Fallback to pre-optimized assets
  const extension = cleanSrc.split('.').pop()?.toLowerCase();
  const baseName = cleanSrc.replace(/\.[^/.]+$/, '');
  
  // Try to use optimized variant
  const optimizedSrc = `images/${baseName}_${width}w.webp`;
  return `${CDN_URL}/${optimizedSrc}`;
}

/**
 * Generate responsive image URLs for different formats and sizes
 */
export function generateResponsiveUrls(src, sizes = [320, 640, 768, 1024, 1280, 1920]) {
  const formats = ['avif', 'webp', 'jpeg'];
  const urls = {};
  
  formats.forEach(format => {
    urls[format] = sizes.map(width => ({
      width,
      url: imageLoader({ 
        src: src.replace(/\.[^/.]+$/, `.${format}`), 
        width, 
        quality: format === 'avif' ? 80 : 85 
      }),
    }));
  });
  
  return urls;
}

/**
 * Get the best image format based on browser support
 */
export function getBestFormat() {
  if (typeof window === 'undefined') return 'webp';
  
  // Check for AVIF support
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  
  try {
    const avifSupported = canvas.toDataURL('image/avif').indexOf('data:image/avif') === 0;
    if (avifSupported) return 'avif';
  } catch (e) {
    // AVIF not supported
  }
  
  // Check for WebP support
  try {
    const webpSupported = canvas.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    if (webpSupported) return 'webp';
  } catch (e) {
    // WebP not supported
  }
  
  return 'jpeg';
}

/**
 * Preload critical images
 */
export function preloadImage(src, options = {}) {
  if (typeof window === 'undefined') return;
  
  const { width = 1920, quality = 85, priority = false } = options;
  const url = imageLoader({ src, width, quality });
  
  const link = document.createElement('link');
  link.rel = priority ? 'preload' : 'prefetch';
  link.as = 'image';
  link.href = url;
  
  // Add responsive preloading
  const format = getBestFormat();
  if (format !== 'jpeg') {
    link.type = `image/${format}`;
  }
  
  document.head.appendChild(link);
}

/**
 * Generate srcset string for responsive images
 */
export function generateSrcSet(src, sizes = [320, 640, 768, 1024, 1280, 1920], quality = 85) {
  return sizes
    .map(width => `${imageLoader({ src, width, quality })} ${width}w`)
    .join(', ');
}

/**
 * Generate picture element markup for maximum optimization
 */
export function generatePictureMarkup(src, alt, className, sizes = '100vw') {
  const responsiveUrls = generateResponsiveUrls(src);
  const defaultSrc = imageLoader({ src, width: 1280, quality: 85 });
  
  return `
    <picture ${className ? `class="${className}"` : ''}>
      ${responsiveUrls.avif ? `
        <source 
          srcset="${responsiveUrls.avif.map(({ url, width }) => `${url} ${width}w`).join(', ')}"
          sizes="${sizes}"
          type="image/avif">
      ` : ''}
      ${responsiveUrls.webp ? `
        <source 
          srcset="${responsiveUrls.webp.map(({ url, width }) => `${url} ${width}w`).join(', ')}"
          sizes="${sizes}"
          type="image/webp">
      ` : ''}
      <img 
        src="${defaultSrc}"
        srcset="${responsiveUrls.jpeg ? responsiveUrls.jpeg.map(({ url, width }) => `${url} ${width}w`).join(', ') : generateSrcSet(src)}"
        sizes="${sizes}"
        alt="${alt}"
        loading="lazy"
        decoding="async"
        ${className ? `class="${className}"` : ''}>
    </picture>
  `.trim();
}