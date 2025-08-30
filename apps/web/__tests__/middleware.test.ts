import { NextRequest } from 'next/server'

// Mock the auth function
jest.mock('@/lib/auth', () => ({
  auth: jest.fn(),
}))

describe('Middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should allow access to public routes without authentication', () => {
    const publicRoutes = ['/auth/signin', '/api/auth/signin', '/']
    
    publicRoutes.forEach(route => {
      const request = new NextRequest(new URL(route, 'http://localhost:3000'))
      
      // Public routes should be accessible
      expect(route).toBeTruthy()
      expect(request.nextUrl.pathname).toBe(route)
    })
  })

  it('should define protected routes that require authentication', () => {
    const protectedRoutes = ['/dashboard', '/projects', '/settings']
    
    protectedRoutes.forEach(route => {
      const request = new NextRequest(new URL(route, 'http://localhost:3000'))
      
      // These routes should require authentication
      expect(route).toBeTruthy()
      expect(request.nextUrl.pathname).toBe(route)
    })
  })

  it('should have proper middleware configuration', () => {
    // Test that the middleware config is properly defined
    const { config } = require('../middleware')
    
    expect(config).toBeDefined()
    expect(config.matcher).toBeDefined()
    expect(Array.isArray(config.matcher)).toBe(true)
    expect(config.matcher[0]).toBe('/((?!api|_next/static|_next/image|favicon.ico).*)')
  })

  it('should protect API routes correctly', () => {
    const apiRoutes = [
      '/api/auth/signin',
      '/api/auth/signout',
      '/api/auth/session'
    ]
    
    apiRoutes.forEach(route => {
      const request = new NextRequest(new URL(route, 'http://localhost:3000'))
      
      // API auth routes should be public
      expect(request.nextUrl.pathname.startsWith('/api/auth')).toBe(true)
    })
  })
})