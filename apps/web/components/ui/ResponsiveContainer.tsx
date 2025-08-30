'use client';

import { useState, useEffect } from 'react';

interface ResponsiveContainerProps {
  children: React.ReactNode;
  breakpoint?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

interface UseBreakpointReturn {
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isWide: boolean;
  currentBreakpoint: 'mobile' | 'tablet' | 'desktop' | 'wide';
}

export function useBreakpoint(): UseBreakpointReturn {
  const [breakpoint, setBreakpoint] = useState<UseBreakpointReturn>({
    isMobile: false,
    isTablet: false,
    isDesktop: false,
    isWide: false,
    currentBreakpoint: 'desktop'
  });

  useEffect(() => {
    const updateBreakpoint = () => {
      const width = window.innerWidth;
      
      const newBreakpoint: UseBreakpointReturn = {
        isMobile: width < 768,
        isTablet: width >= 768 && width < 992,
        isDesktop: width >= 992 && width < 1200,
        isWide: width >= 1200,
        currentBreakpoint: 
          width < 768 ? 'mobile' :
          width < 992 ? 'tablet' :
          width < 1200 ? 'desktop' : 'wide'
      };
      
      setBreakpoint(newBreakpoint);
    };

    // Initial check
    updateBreakpoint();

    // Listen for resize events
    window.addEventListener('resize', updateBreakpoint);

    return () => window.removeEventListener('resize', updateBreakpoint);
  }, []);

  return breakpoint;
}

export function ResponsiveContainer({ 
  children, 
  breakpoint = 'md',
  className = '' 
}: ResponsiveContainerProps) {
  const { isMobile, isTablet, isDesktop, isWide } = useBreakpoint();

  const getContainerClass = () => {
    const baseClass = 'responsive-container';
    const breakpointClass = 
      breakpoint === 'sm' ? 'container-sm' :
      breakpoint === 'md' ? 'container-md' :
      breakpoint === 'lg' ? 'container-lg' :
      'container-xl';
    
    const responsiveClass = 
      isMobile ? 'is-mobile' :
      isTablet ? 'is-tablet' :
      isDesktop ? 'is-desktop' :
      'is-wide';

    return `${baseClass} ${breakpointClass} ${responsiveClass} ${className}`.trim();
  };

  return (
    <div className={getContainerClass()}>
      {children}
    </div>
  );
}

// Hook for conditional rendering based on screen size
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    if (media.matches !== matches) {
      setMatches(media.matches);
    }
    
    const listener = () => setMatches(media.matches);
    media.addEventListener('change', listener);
    
    return () => media.removeEventListener('change', listener);
  }, [matches, query]);

  return matches;
}

// Component for conditional rendering
interface ShowProps {
  above?: 'sm' | 'md' | 'lg' | 'xl';
  below?: 'sm' | 'md' | 'lg' | 'xl';
  only?: 'mobile' | 'tablet' | 'desktop' | 'wide';
  children: React.ReactNode;
}

export function Show({ above, below, only, children }: ShowProps) {
  const { isMobile, isTablet, isDesktop, isWide, currentBreakpoint } = useBreakpoint();

  // Only show for specific breakpoint
  if (only) {
    const shouldShow = currentBreakpoint === only;
    return shouldShow ? <>{children}</> : null;
  }

  // Show above certain breakpoint
  if (above) {
    const shouldShow = 
      (above === 'sm' && !isMobile) ||
      (above === 'md' && (isDesktop || isWide)) ||
      (above === 'lg' && isWide);
    
    return shouldShow ? <>{children}</> : null;
  }

  // Show below certain breakpoint
  if (below) {
    const shouldShow = 
      (below === 'xl' && !isWide) ||
      (below === 'lg' && (isMobile || isTablet)) ||
      (below === 'md' && isMobile);
    
    return shouldShow ? <>{children}</> : null;
  }

  return <>{children}</>;
}