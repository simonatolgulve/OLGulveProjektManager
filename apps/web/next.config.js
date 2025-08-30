/** @type {import('next').NextConfig} */
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');
const CompressionPlugin = require('compression-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');

// CDN Configuration
const isDevelopment = process.env.NODE_ENV === 'development';
const isProduction = process.env.NODE_ENV === 'production';
const CDN_URL = process.env.CDN_URL || 'https://cdn.olgulve.com';

const nextConfig = {
  // Configuration for Next.js 14.2.13 with React 18
  reactStrictMode: false,
  
  // Output configuration
  output: 'standalone',
  
  // CDN Configuration for production - disabled in development
  assetPrefix: isProduction && CDN_URL ? CDN_URL : '',
  
  // Performance optimizations
  compress: true,
  poweredByHeader: false,
  
  // Image optimization with CDN integration
  images: {
    domains: ['localhost', 'olgulve.com', 'cdn.olgulve.com'],
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [320, 640, 768, 1024, 1280, 1600, 1920, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 days
    loader: isProduction ? 'custom' : 'default',
    loaderFile: isProduction ? './lib/image-loader.js' : undefined,
    unoptimized: false,
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  
  // Optimize production builds
  productionBrowserSourceMaps: false,
  generateBuildId: async () => {
    // Generate consistent build IDs for better caching
    return process.env.BUILD_ID || `build-${Date.now()}`;
  },
  
  // CDN-optimized static file handling
  trailingSlash: false,
  cleanDistDir: true,
  
  // HTTP headers for security and caching
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          }
        ]
      },
      {
        source: '/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable'
          },
          {
            key: 'CDN-Cache-Control',
            value: 'max-age=31536000'
          }
        ]
      },
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable'
          },
          {
            key: 'CDN-Cache-Control',
            value: 'max-age=31536000'
          }
        ]
      },
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, s-maxage=31536000'
          },
          {
            key: 'CDN-Cache-Control',
            value: 'max-age=2678400'
          },
          {
            key: 'Vary',
            value: 'Accept, Accept-Encoding'
          }
        ]
      },
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate'
          },
          {
            key: 'CDN-Cache-Control',
            value: 'no-cache'
          }
        ]
      }
    ];
  },
  
  // Webpack configuration with advanced optimizations
  webpack: (config, { dev, isServer, webpack }) => {
    // Handle server-side packages
    if (isServer) {
      config.externals = [...(config.externals || []), 'bcryptjs', 'canvas'];
    }
    
    // Client-side optimizations
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
        canvas: false,
      };
      
      // Optimize chunks
      config.optimization = {
        ...config.optimization,
        minimize: !dev,
        minimizer: [
          new TerserPlugin({
            terserOptions: {
              parse: {
                ecma: 8,
              },
              compress: {
                ecma: 5,
                warnings: false,
                comparisons: false,
                inline: 2,
                drop_console: process.env.NODE_ENV === 'production',
                drop_debugger: true,
                pure_funcs: ['console.log', 'console.info'],
              },
              mangle: {
                safari10: true,
              },
              output: {
                ecma: 5,
                comments: false,
                ascii_only: true,
              },
            },
            parallel: true,
          }),
        ],
        splitChunks: {
          chunks: 'all',
          cacheGroups: {
            default: false,
            vendors: false,
            framework: {
              name: 'framework',
              chunks: 'all',
              test: /(?<!node_modules.*)[\\/]node_modules[\\/](react|react-dom|scheduler|prop-types|use-subscription)[\\/]/,
              priority: 40,
              enforce: true,
            },
            lib: {
              test(module) {
                return module.size() > 160000 &&
                  /node_modules[/\\]/.test(module.identifier());
              },
              name(module) {
                const hash = require('crypto')
                  .createHash('sha1')
                  .update(module.identifier())
                  .digest('hex');
                return hash.substring(0, 8);
              },
              priority: 30,
              minChunks: 1,
              reuseExistingChunk: true,
            },
            commons: {
              name: 'commons',
              minChunks: 2,
              priority: 20,
            },
            shared: {
              name(module, chunks) {
                return 'shared-' +
                  require('crypto')
                    .createHash('sha1')
                    .update(chunks.map(c => c.name).join('_'))
                    .digest('hex')
                    .substring(0, 8);
              },
              priority: 10,
              minChunks: 2,
              reuseExistingChunk: true,
            },
          },
          maxAsyncRequests: 30,
          maxInitialRequests: 25,
        },
        runtimeChunk: {
          name: 'runtime',
        },
      };
      
      // Add compression plugin for production
      if (!dev) {
        config.plugins.push(
          new CompressionPlugin({
            filename: '[path][base].gz',
            algorithm: 'gzip',
            test: /\.(js|css|html|svg)$/,
            threshold: 8192,
            minRatio: 0.8,
          }),
          new CompressionPlugin({
            filename: '[path][base].br',
            algorithm: 'brotliCompress',
            test: /\.(js|css|html|svg)$/,
            compressionOptions: {
              level: 11,
            },
            threshold: 8192,
            minRatio: 0.8,
          })
        );
      }
      
      // Bundle analyzer in development
      if (process.env.ANALYZE === 'true') {
        config.plugins.push(
          new BundleAnalyzerPlugin({
            analyzerMode: 'server',
            analyzerPort: 8888,
            openAnalyzer: true,
          })
        );
      }
    }
    
    // Add module aliases for cleaner imports
    config.resolve.alias = {
      ...config.resolve.alias,
      '@components': require('path').resolve(__dirname, 'components'),
      '@lib': require('path').resolve(__dirname, 'lib'),
      '@hooks': require('path').resolve(__dirname, 'hooks'),
      '@styles': require('path').resolve(__dirname, 'styles'),
      '@utils': require('path').resolve(__dirname, 'utils'),
    };
    
    return config;
  },
  
  // Experimental features for performance
  experimental: {
    optimizeCss: true,
    scrollRestoration: true,
    optimizePackageImports: [
      'lucide-react',
      'react-bootstrap',
      '@radix-ui/react-select',
      'react-select',
    ],
  },
  
  // Server actions are enabled by default in Next.js 14
}

module.exports = nextConfig