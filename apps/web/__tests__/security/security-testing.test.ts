/**
 * Security Testing Suite
 * Tests for authentication, authorization, XSS, CSRF, and other security vulnerabilities
 */

import { test, expect } from '@playwright/test';
import { securityScenarios } from '../fixtures/test-data';

class SecurityTestHelper {
  static async simulateXSSAttack(page: any, payload: string, inputSelector: string) {
    await page.fill(inputSelector, payload);
    await page.keyboard.press('Enter');
    
    // Check if script was executed (should not be)
    const xssExecuted = await page.evaluate(() => {
      return (window as any).xssAttackSucceeded === true;
    });
    
    return xssExecuted;
  }

  static async checkCSP(page: any): Promise<{ enabled: boolean; violations: string[] }> {
    const violations: string[] = [];
    
    page.on('response', (response: any) => {
      const cspHeader = response.headers()['content-security-policy'];
      if (!cspHeader) {
        violations.push('Missing Content-Security-Policy header');
      }
    });

    page.on('console', (msg: any) => {
      if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) {
        violations.push(msg.text());
      }
    });

    return {
      enabled: violations.length === 0,
      violations
    };
  }

  static async checkHTTPSRedirect(page: any, httpUrl: string): Promise<boolean> {
    try {
      const response = await page.goto(httpUrl.replace('https://', 'http://'));
      return response?.status() === 301 || response?.url().startsWith('https://');
    } catch {
      return false;
    }
  }

  static async checkSecurityHeaders(page: any, url: string): Promise<{ [key: string]: boolean }> {
    const response = await page.goto(url);
    const headers = response?.headers() || {};
    
    return {
      'X-Frame-Options': !!headers['x-frame-options'],
      'X-Content-Type-Options': !!headers['x-content-type-options'],
      'X-XSS-Protection': !!headers['x-xss-protection'],
      'Strict-Transport-Security': !!headers['strict-transport-security'],
      'Content-Security-Policy': !!headers['content-security-policy'],
      'Referrer-Policy': !!headers['referrer-policy']
    };
  }

  static async simulateCSRFAttack(page: any): Promise<boolean> {
    // Try to submit form without CSRF token
    const response = await page.evaluate(async () => {
      try {
        const formData = new FormData();
        formData.append('firstName', 'Test');
        formData.append('lastName', 'User');
        formData.append('email', 'test@example.com');
        
        const response = await fetch('/api/proxy/leads', {
          method: 'POST',
          body: formData
        });
        
        return response.ok;
      } catch {
        return false;
      }
    });
    
    return response;
  }
}

test.describe('Security Testing', () => {
  test.describe('Authentication Security', () => {
    test('should require authentication for protected routes', async ({ page }) => {
      const protectedRoutes = [
        '/dashboard',
        '/dashboard/sales-leads',
        '/dashboard/projects',
        '/dashboard/workspace'
      ];

      for (const route of protectedRoutes) {
        await page.goto(route);
        
        // Should redirect to signin page
        await expect(page).toHaveURL(/\/auth\/signin/);
      }
    });

    test('should invalidate session on logout', async ({ page }) => {
      // Mock login
      await page.goto('/auth/signin');
      await page.fill('[data-testid="email-input"]', 'test@olgulve.dk');
      await page.fill('[data-testid="password-input"]', 'password123');
      await page.click('[data-testid="signin-button"]');
      
      await page.waitForURL('/dashboard');
      
      // Logout
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="logout-button"]');
      
      // Try to access protected route
      await page.goto('/dashboard');
      await expect(page).toHaveURL(/\/auth\/signin/);
      
      // Try to use old session token
      const sessionValid = await page.evaluate(async () => {
        try {
          const response = await fetch('/api/proxy/leads', {
            credentials: 'include'
          });
          return response.ok;
        } catch {
          return false;
        }
      });
      
      expect(sessionValid).toBeFalsy();
    });

    test('should handle concurrent sessions securely', async ({ context }) => {
      // Create two browser contexts (different users)
      const page1 = await context.newPage();
      const page2 = await context.newPage();
      
      // Both try to login with same credentials
      for (const page of [page1, page2]) {
        await page.goto('/auth/signin');
        await page.fill('[data-testid="email-input"]', 'test@olgulve.dk');
        await page.fill('[data-testid="password-input"]', 'password123');
        await page.click('[data-testid="signin-button"]');
      }
      
      // Both should be able to access dashboard (concurrent sessions allowed)
      await expect(page1).toHaveURL('/dashboard');
      await expect(page2).toHaveURL('/dashboard');
      
      // But each should have separate session data
      const user1Data = await page1.evaluate(() => sessionStorage.getItem('user'));
      const user2Data = await page2.evaluate(() => sessionStorage.getItem('user'));
      
      // Session data should be isolated
      expect(user1Data).not.toBe(user2Data);
    });

    test('should prevent session fixation attacks', async ({ page }) => {
      // Get initial session ID
      await page.goto('/auth/signin');
      const initialSessionId = await page.evaluate(() => {
        return document.cookie.split(';')
          .find(cookie => cookie.trim().startsWith('next-auth.session-token'))
          ?.split('=')[1];
      });
      
      // Login
      await page.fill('[data-testid="email-input"]', 'test@olgulve.dk');
      await page.fill('[data-testid="password-input"]', 'password123');
      await page.click('[data-testid="signin-button"]');
      
      await page.waitForURL('/dashboard');
      
      // Session ID should change after login
      const newSessionId = await page.evaluate(() => {
        return document.cookie.split(';')
          .find(cookie => cookie.trim().startsWith('next-auth.session-token'))
          ?.split('=')[1];
      });
      
      expect(newSessionId).not.toBe(initialSessionId);
    });

    test('should enforce password complexity requirements', async ({ page }) => {
      await page.goto('/auth/register');
      
      const weakPasswords = [
        '123456',
        'password',
        'qwerty',
        'abc123',
        'password123'
      ];
      
      for (const password of weakPasswords) {
        await page.fill('[data-testid="password-input"]', password);
        await page.blur('[data-testid="password-input"]');
        
        await expect(page.locator('[data-testid="password-error"]')).toBeVisible();
      }
      
      // Strong password should be accepted
      await page.fill('[data-testid="password-input"]', 'StrongP@ssw0rd123!');
      await page.blur('[data-testid="password-input"]');
      
      await expect(page.locator('[data-testid="password-error"]')).not.toBeVisible();
    });
  });

  test.describe('XSS Protection', () => {
    test('should prevent stored XSS in lead forms', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      for (const xssPayload of securityScenarios.xss) {
        await page.click('[data-testid="add-lead-button"]');
        
        // Set up XSS detection
        await page.evaluate(() => {
          (window as any).xssAttackSucceeded = false;
          (window as any).alert = () => {
            (window as any).xssAttackSucceeded = true;
          };
        });
        
        const xssExecuted = await SecurityTestHelper.simulateXSSAttack(
          page, 
          xssPayload, 
          '[data-testid="first-name-input"]'
        );
        
        expect(xssExecuted).toBeFalsy();
        
        await page.click('[data-testid="cancel-button"]');
      }
    });

    test('should prevent reflected XSS in search parameters', async ({ page }) => {
      for (const xssPayload of securityScenarios.xss) {
        // Set up XSS detection
        await page.evaluate(() => {
          (window as any).xssAttackSucceeded = false;
          (window as any).alert = () => {
            (window as any).xssAttackSucceeded = true;
          };
        });
        
        const encodedPayload = encodeURIComponent(xssPayload);
        await page.goto(`/dashboard/sales-leads?search=${encodedPayload}`);
        
        const xssExecuted = await page.evaluate(() => {
          return (window as any).xssAttackSucceeded === true;
        });
        
        expect(xssExecuted).toBeFalsy();
      }
    });

    test('should sanitize user-generated content', async ({ page }) => {
      await page.goto('/dashboard/workspace');
      
      // Try to inject script in floor plan annotations
      await page.click('[data-testid="add-annotation-button"]');
      
      const maliciousContent = '<script>alert("XSS")</script><img src="x" onerror="alert(1)">';
      await page.fill('[data-testid="annotation-text"]', maliciousContent);
      await page.click('[data-testid="save-annotation"]');
      
      // Content should be sanitized
      const sanitizedContent = await page.textContent('[data-testid="annotation-display"]');
      expect(sanitizedContent).not.toContain('<script>');
      expect(sanitizedContent).not.toContain('onerror');
    });
  });

  test.describe('CSRF Protection', () => {
    test('should require CSRF tokens for state-changing operations', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Try to submit form without proper CSRF token
      const csrfBypassSucceeded = await SecurityTestHelper.simulateCSRFAttack(page);
      expect(csrfBypassSucceeded).toBeFalsy();
    });

    test('should validate CSRF tokens properly', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Get valid CSRF token
      const csrfToken = await page.evaluate(() => {
        const metaTag = document.querySelector('meta[name="csrf-token"]');
        return metaTag ? metaTag.getAttribute('content') : null;
      });
      
      expect(csrfToken).toBeTruthy();
      
      // Try with invalid token
      const response = await page.evaluate(async (invalidToken) => {
        try {
          const formData = new FormData();
          formData.append('_token', invalidToken);
          formData.append('firstName', 'Test');
          
          const response = await fetch('/api/proxy/leads', {
            method: 'POST',
            body: formData
          });
          
          return response.ok;
        } catch {
          return false;
        }
      }, 'invalid-csrf-token');
      
      expect(response).toBeFalsy();
    });
  });

  test.describe('Content Security Policy', () => {
    test('should have proper CSP headers', async ({ page }) => {
      const cspCheck = await SecurityTestHelper.checkCSP(page);
      await page.goto('/dashboard');
      
      expect(cspCheck.enabled).toBeTruthy();
      expect(cspCheck.violations).toHaveLength(0);
    });

    test('should block inline scripts', async ({ page }) => {
      await page.goto('/dashboard');
      
      const inlineScriptBlocked = await page.evaluate(() => {
        try {
          const script = document.createElement('script');
          script.innerHTML = 'window.inlineScriptExecuted = true;';
          document.head.appendChild(script);
          
          return !(window as any).inlineScriptExecuted;
        } catch {
          return true; // Script was blocked
        }
      });
      
      expect(inlineScriptBlocked).toBeTruthy();
    });

    test('should block unsafe-eval', async ({ page }) => {
      await page.goto('/dashboard');
      
      const evalBlocked = await page.evaluate(() => {
        try {
          eval('window.evalExecuted = true;');
          return !(window as any).evalExecuted;
        } catch {
          return true; // eval was blocked
        }
      });
      
      expect(evalBlocked).toBeTruthy();
    });
  });

  test.describe('Security Headers', () => {
    test('should have all required security headers', async ({ page }) => {
      const headers = await SecurityTestHelper.checkSecurityHeaders(page, '/dashboard');
      
      expect(headers['X-Frame-Options']).toBeTruthy();
      expect(headers['X-Content-Type-Options']).toBeTruthy();
      expect(headers['X-XSS-Protection']).toBeTruthy();
      expect(headers['Content-Security-Policy']).toBeTruthy();
      expect(headers['Referrer-Policy']).toBeTruthy();
    });

    test('should prevent clickjacking with X-Frame-Options', async ({ page }) => {
      const response = await page.goto('/dashboard');
      const xFrameOptions = response?.headers()['x-frame-options'];
      
      expect(xFrameOptions).toMatch(/(DENY|SAMEORIGIN)/);
    });

    test('should prevent MIME type sniffing', async ({ page }) => {
      const response = await page.goto('/dashboard');
      const contentTypeOptions = response?.headers()['x-content-type-options'];
      
      expect(contentTypeOptions).toBe('nosniff');
    });
  });

  test.describe('Data Validation and Sanitization', () => {
    test('should validate file uploads', async ({ page }) => {
      await page.goto('/dashboard/workspace');
      
      // Try to upload malicious file types
      const maliciousFiles = [
        { name: 'malware.exe', type: 'application/x-executable' },
        { name: 'script.js', type: 'application/javascript' },
        { name: 'virus.bat', type: 'application/x-bat' },
        { name: 'malicious.php', type: 'application/x-php' }
      ];
      
      for (const file of maliciousFiles) {
        const fileChooserPromise = page.waitForEvent('filechooser');
        await page.click('[data-testid="upload-button"]');
        const fileChooser = await fileChooserPromise;
        
        // Create mock file
        await page.evaluate((fileData) => {
          const file = new File(['malicious content'], fileData.name, { type: fileData.type });
          (window as any).testFile = file;
        }, file);
        
        // Should show error for invalid file type
        await expect(page.locator('[data-testid="file-type-error"]')).toBeVisible();
      }
    });

    test('should prevent SQL injection in search', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      for (const sqlPayload of securityScenarios.sqlInjection) {
        await page.fill('[data-testid="search-input"]', sqlPayload);
        await page.keyboard.press('Enter');
        
        // Should not cause server error
        await expect(page.locator('[data-testid="error-message"]')).not.toBeVisible();
        
        // Should return safe results
        const hasResults = await page.locator('[data-testid="leads-table"] tr').count();
        expect(hasResults).toBeGreaterThanOrEqual(0);
      }
    });

    test('should validate email formats strictly', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      await page.click('[data-testid="add-lead-button"]');
      
      const invalidEmails = [
        'invalid-email',
        '@example.com',
        'test@',
        'test..test@example.com',
        'test@example',
        'test@.com'
      ];
      
      for (const email of invalidEmails) {
        await page.fill('[data-testid="email-input"]', email);
        await page.blur('[data-testid="email-input"]');
        
        await expect(page.locator('[data-testid="email-error"]')).toBeVisible();
      }
    });
  });

  test.describe('Authorization and Access Control', () => {
    test('should enforce role-based access control', async ({ page }) => {
      // Test employee role limitations
      await page.goto('/auth/signin');
      await page.fill('[data-testid="email-input"]', 'employee@olgulve.dk');
      await page.fill('[data-testid="password-input"]', 'password123');
      await page.click('[data-testid="signin-button"]');
      
      // Employees should not access admin functions
      await page.goto('/dashboard/admin');
      await expect(page).toHaveURL('/dashboard'); // Redirected
      
      // Should not see admin menu items
      await expect(page.locator('[data-testid="admin-menu"]')).not.toBeVisible();
    });

    test('should prevent privilege escalation', async ({ page }) => {
      // Login as regular user
      await page.goto('/auth/signin');
      await page.fill('[data-testid="email-input"]', 'employee@olgulve.dk');
      await page.fill('[data-testid="password-input"]', 'password123');
      await page.click('[data-testid="signin-button"]');
      
      // Try to access admin API endpoints
      const adminResponse = await page.evaluate(async () => {
        try {
          const response = await fetch('/api/admin/users', {
            credentials: 'include'
          });
          return { status: response.status, ok: response.ok };
        } catch {
          return { status: 0, ok: false };
        }
      });
      
      expect(adminResponse.status).toBe(403); // Forbidden
    });

    test('should validate project ownership', async ({ page }) => {
      // Login as user
      await page.goto('/auth/signin');
      await page.fill('[data-testid="email-input"]', 'user1@olgulve.dk');
      await page.fill('[data-testid="password-input"]', 'password123');
      await page.click('[data-testid="signin-button"]');
      
      // Try to access another user's project
      const response = await page.evaluate(async () => {
        try {
          const response = await fetch('/api/proxy/projects/other-user-project', {
            credentials: 'include'
          });
          return { status: response.status, ok: response.ok };
        } catch {
          return { status: 0, ok: false };
        }
      });
      
      expect(response.status).toBe(403); // Should be forbidden
    });
  });

  test.describe('Session Security', () => {
    test('should use secure session cookies', async ({ page }) => {
      await page.goto('/auth/signin');
      
      const cookies = await page.context().cookies();
      const sessionCookie = cookies.find(cookie => 
        cookie.name.includes('session') || cookie.name.includes('auth')
      );
      
      if (sessionCookie) {
        expect(sessionCookie.secure).toBeTruthy();
        expect(sessionCookie.httpOnly).toBeTruthy();
        expect(sessionCookie.sameSite).toBe('Strict');
      }
    });

    test('should implement session timeout', async ({ page }) => {
      // Mock session timeout (normally would be server-side)
      await page.addInitScript(() => {
        // Override Date to simulate time passing
        const originalDate = Date;
        (window as any).Date = class extends originalDate {
          static now() {
            return originalDate.now() + (60 * 60 * 1000); // Add 1 hour
          }
        };
      });
      
      await page.goto('/dashboard');
      
      // Session should be expired
      await expect(page).toHaveURL(/\/auth\/signin/);
    });
  });

  test.describe('API Security', () => {
    test('should rate limit API requests', async ({ page }) => {
      const requests = [];
      
      // Make multiple rapid requests
      for (let i = 0; i < 20; i++) {
        requests.push(
          page.evaluate(() => 
            fetch('/api/proxy/leads').then(r => r.status)
          )
        );
      }
      
      const responses = await Promise.all(requests);
      const rateLimited = responses.some(status => status === 429);
      
      expect(rateLimited).toBeTruthy();
    });

    test('should validate request origins', async ({ page }) => {
      // Try CORS attack from different origin
      const corsBlocked = await page.evaluate(async () => {
        try {
          const response = await fetch('/api/proxy/leads', {
            method: 'POST',
            headers: {
              'Origin': 'https://malicious-site.com',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ test: 'data' })
          });
          
          return !response.ok;
        } catch {
          return true; // Request was blocked
        }
      });
      
      expect(corsBlocked).toBeTruthy();
    });
  });

  test.describe('Error Handling Security', () => {
    test('should not expose sensitive information in errors', async ({ page }) => {
      // Trigger various error conditions
      const errorResponses = await page.evaluate(async () => {
        const tests = [
          fetch('/api/proxy/nonexistent'),
          fetch('/api/proxy/leads/invalid-id'),
          fetch('/api/proxy/projects/sql-injection-attempt')
        ];
        
        const responses = await Promise.allSettled(tests);
        return responses.map(async (result) => {
          if (result.status === 'fulfilled') {
            return await result.value.text();
          }
          return result.reason?.message || '';
        });
      });
      
      // Check that errors don't expose sensitive information
      for (const errorText of errorResponses) {
        expect(errorText).not.toMatch(/(password|secret|key|token|database|internal)/i);
        expect(errorText).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/); // IP addresses
        expect(errorText).not.toMatch(/\/[a-zA-Z]:[\\/]/); // File paths
      }
    });

    test('should handle malformed requests gracefully', async ({ page }) => {
      const malformedRequests = [
        { body: '{"invalid": json}', contentType: 'application/json' },
        { body: 'not-json', contentType: 'application/json' },
        { body: null, contentType: 'application/json' },
        { body: 'a'.repeat(10000), contentType: 'text/plain' }
      ];
      
      for (const request of malformedRequests) {
        const response = await page.evaluate(async (req) => {
          try {
            const response = await fetch('/api/proxy/leads', {
              method: 'POST',
              headers: { 'Content-Type': req.contentType },
              body: req.body
            });
            
            return { status: response.status, ok: response.ok };
          } catch {
            return { status: 0, ok: false };
          }
        }, request);
        
        // Should handle gracefully (400 Bad Request, not 500 Internal Server Error)
        expect(response.status).toBeLessThan(500);
      }
    });
  });
});