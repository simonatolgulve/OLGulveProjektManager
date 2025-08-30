/**
 * Performance monitoring and optimization utilities
 */

interface PerformanceMetrics {
  fcp?: number; // First Contentful Paint
  lcp?: number; // Largest Contentful Paint
  fid?: number; // First Input Delay
  cls?: number; // Cumulative Layout Shift
  ttfb?: number; // Time to First Byte
  tti?: number; // Time to Interactive
  tbt?: number; // Total Blocking Time
}

class PerformanceMonitor {
  private metrics: PerformanceMetrics = {};
  private observers: Map<string, PerformanceObserver> = new Map();

  constructor() {
    if (typeof window !== 'undefined') {
      this.init();
    }
  }

  private init() {
    // Web Vitals
    this.observeWebVitals();
    
    // Navigation timing
    this.observeNavigationTiming();
    
    // Resource timing
    this.observeResourceTiming();
    
    // Long tasks
    this.observeLongTasks();
  }

  private observeWebVitals() {
    // FCP and LCP
    try {
      const paintObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') {
            this.metrics.fcp = entry.startTime;
            this.reportMetric('FCP', entry.startTime);
          }
          if (entry.entryType === 'largest-contentful-paint') {
            this.metrics.lcp = entry.startTime;
            this.reportMetric('LCP', entry.startTime);
          }
        }
      });
      paintObserver.observe({ entryTypes: ['paint', 'largest-contentful-paint'] });
      this.observers.set('paint', paintObserver);
    } catch (e) {
      console.warn('Paint Observer not supported');
    }

    // FID
    try {
      const fidObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.entryType === 'first-input') {
            const fid = (entry as any).processingStart - entry.startTime;
            this.metrics.fid = fid;
            this.reportMetric('FID', fid);
          }
        }
      });
      fidObserver.observe({ entryTypes: ['first-input'] });
      this.observers.set('fid', fidObserver);
    } catch (e) {
      console.warn('FID Observer not supported');
    }

    // CLS
    let clsValue = 0;
    let clsEntries: PerformanceEntry[] = [];
    try {
      const clsObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!(entry as any).hadRecentInput) {
            clsEntries.push(entry);
            clsValue += (entry as any).value;
          }
        }
        this.metrics.cls = clsValue;
        this.reportMetric('CLS', clsValue);
      });
      clsObserver.observe({ entryTypes: ['layout-shift'] });
      this.observers.set('cls', clsObserver);
    } catch (e) {
      console.warn('CLS Observer not supported');
    }
  }

  private observeNavigationTiming() {
    if (window.performance && window.performance.timing) {
      const timing = window.performance.timing;
      const navigationStart = timing.navigationStart;

      // TTFB
      if (timing.responseStart) {
        this.metrics.ttfb = timing.responseStart - navigationStart;
        this.reportMetric('TTFB', this.metrics.ttfb);
      }

      // TTI approximation
      if (timing.domInteractive) {
        this.metrics.tti = timing.domInteractive - navigationStart;
        this.reportMetric('TTI', this.metrics.tti);
      }
    }
  }

  private observeResourceTiming() {
    try {
      const resourceObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        for (const entry of entries) {
          if (entry.entryType === 'resource') {
            const resource = entry as PerformanceResourceTiming;
            if (resource.duration > 1000) {
              console.warn(`Slow resource: ${resource.name} took ${resource.duration}ms`);
            }
          }
        }
      });
      resourceObserver.observe({ entryTypes: ['resource'] });
      this.observers.set('resource', resourceObserver);
    } catch (e) {
      console.warn('Resource Observer not supported');
    }
  }

  private observeLongTasks() {
    try {
      let totalBlockingTime = 0;
      const longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const duration = entry.duration;
          if (duration > 50) {
            totalBlockingTime += duration - 50;
            console.warn(`Long task detected: ${duration}ms`);
          }
        }
        this.metrics.tbt = totalBlockingTime;
        this.reportMetric('TBT', totalBlockingTime);
      });
      longTaskObserver.observe({ entryTypes: ['longtask'] });
      this.observers.set('longtask', longTaskObserver);
    } catch (e) {
      console.warn('Long Task Observer not supported');
    }
  }

  private reportMetric(name: string, value: number) {
    // Log to console in development
    if (process.env.NODE_ENV === 'development') {
      const status = this.getMetricStatus(name, value);
      console.log(`[Performance] ${name}: ${value.toFixed(2)}ms ${status}`);
    }

    // Send to analytics in production
    if (process.env.NODE_ENV === 'production' && typeof window !== 'undefined') {
      // Send to your analytics service
      if ((window as any).gtag) {
        (window as any).gtag('event', 'performance', {
          event_category: 'Web Vitals',
          event_label: name,
          value: Math.round(value),
        });
      }
    }
  }

  private getMetricStatus(name: string, value: number): string {
    const thresholds: Record<string, { good: number; needs_improvement: number }> = {
      FCP: { good: 1800, needs_improvement: 3000 },
      LCP: { good: 2500, needs_improvement: 4000 },
      FID: { good: 100, needs_improvement: 300 },
      CLS: { good: 0.1, needs_improvement: 0.25 },
      TTFB: { good: 800, needs_improvement: 1800 },
      TTI: { good: 3800, needs_improvement: 7300 },
      TBT: { good: 200, needs_improvement: 600 },
    };

    const threshold = thresholds[name];
    if (!threshold) return '';

    if (value <= threshold.good) return '✅';
    if (value <= threshold.needs_improvement) return '⚠️';
    return '❌';
  }

  public getMetrics(): PerformanceMetrics {
    return { ...this.metrics };
  }

  public cleanup() {
    this.observers.forEach((observer) => observer.disconnect());
    this.observers.clear();
  }
}

// Singleton instance
let performanceMonitor: PerformanceMonitor | null = null;

export function initPerformanceMonitoring() {
  if (typeof window !== 'undefined' && !performanceMonitor) {
    performanceMonitor = new PerformanceMonitor();
  }
  return performanceMonitor;
}

export function getPerformanceMetrics(): PerformanceMetrics {
  return performanceMonitor?.getMetrics() || {};
}

// Utility functions for performance optimization
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  return function (this: any, ...args: Parameters<T>) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean;
  return function (this: any, ...args: Parameters<T>) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

// Lazy loading utility
export function lazyLoad<T>(
  importFunc: () => Promise<{ default: T }>
): () => Promise<T> {
  let module: T | null = null;
  return async () => {
    if (!module) {
      const { default: loadedModule } = await importFunc();
      module = loadedModule;
    }
    return module;
  };
}

// Image optimization helper
export function getOptimizedImageUrl(
  src: string,
  width: number,
  quality = 75
): string {
  if (src.startsWith('http') || src.startsWith('//')) {
    return src;
  }
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${quality}`;
}

// Intersection Observer for lazy loading
export function useLazyLoad(
  ref: React.RefObject<HTMLElement>,
  callback: () => void,
  options?: IntersectionObserverInit
) {
  if (typeof window !== 'undefined' && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        callback();
        observer.disconnect();
      }
    }, options);

    if (ref.current) {
      observer.observe(ref.current);
    }

    return () => observer.disconnect();
  }
}

// Request idle callback wrapper
export function requestIdleCallback(
  callback: () => void,
  options?: { timeout?: number }
): number {
  if ('requestIdleCallback' in window) {
    return (window as any).requestIdleCallback(callback, options);
  }
  return (window as any).setTimeout(callback, options?.timeout || 1);
}

export function cancelIdleCallback(id: number) {
  if ('cancelIdleCallback' in window) {
    (window as any).cancelIdleCallback(id);
  } else {
    clearTimeout(id);
  }
}