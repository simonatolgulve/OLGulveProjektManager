'use client';

import { AppNavigation } from './AppNavigation';
import { NotificationSystem } from '../ui/NotificationSystem';

interface AppLayoutProps {
  children: React.ReactNode;
  showNavigation?: boolean;
  className?: string;
}

export function AppLayout({ 
  children, 
  showNavigation = true,
  className = '' 
}: AppLayoutProps) {
  // Since middleware already handles authentication for /dashboard routes,
  // we can always show navigation when showNavigation is true
  // This prevents the navigation from disappearing during session loading
  
  return (
    <NotificationSystem>
      <div className={`app-layout ${className}`}>
        {showNavigation && <AppNavigation />}
        <main className="main-content">
          {children}
        </main>
      </div>
    </NotificationSystem>
  );
}