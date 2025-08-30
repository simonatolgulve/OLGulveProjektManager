'use client';

import { useSession } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

export function SessionDebugger() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [redirectCount, setRedirectCount] = useState(0);
  const [lastPath, setLastPath] = useState('');

  useEffect(() => {
    // Debug logging
    console.log('[SessionDebugger] Current state:', {
      pathname,
      status,
      sessionExists: !!session,
      sessionData: session,
      redirectCount,
      lastPath
    });

    // Detect redirect loops
    if (pathname === '/dashboard' && lastPath !== pathname) {
      setRedirectCount(prev => prev + 1);
      
      if (redirectCount > 2) {
        console.error('[SessionDebugger] REDIRECT LOOP DETECTED!', {
          count: redirectCount,
          pathname,
          lastPath
        });
        
        // Break the loop by preventing further redirects
        window.history.pushState(null, '', pathname);
      }
    }
    
    setLastPath(pathname);
  }, [pathname, status, session, redirectCount, lastPath]);

  // Development-only debug panel
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  return (
    <div 
      style={{
        position: 'fixed',
        bottom: 10,
        right: 10,
        background: 'rgba(0,0,0,0.8)',
        color: 'white',
        padding: '10px',
        borderRadius: '5px',
        fontSize: '12px',
        maxWidth: '300px',
        zIndex: 9999
      }}
    >
      <div><strong>Session Debug</strong></div>
      <div>Status: {status}</div>
      <div>Path: {pathname}</div>
      <div>User: {session?.user?.email || 'None'}</div>
      <div>Redirects: {redirectCount}</div>
      {redirectCount > 2 && (
        <div style={{ color: 'red', fontWeight: 'bold' }}>
          REDIRECT LOOP DETECTED!
        </div>
      )}
    </div>
  );
}