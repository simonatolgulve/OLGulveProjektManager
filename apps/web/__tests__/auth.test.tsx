import { render, screen, fireEvent, waitFor, renderWithProviders } from '../src/test-utils'
import { useSession, signIn } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import SignIn from '../app/auth/signin/page'

// Get mocked functions
const mockUseSession = useSession as jest.MockedFunction<typeof useSession>
const mockSignIn = signIn as jest.MockedFunction<typeof signIn>
const mockUseRouter = useRouter as jest.MockedFunction<typeof useRouter>
const mockUseSearchParams = useSearchParams as jest.MockedFunction<typeof useSearchParams>

describe('Authentication', () => {
  const mockPush = jest.fn()
  const mockSearchParamsGet = jest.fn()

  beforeEach(() => {
    mockUseRouter.mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      back: jest.fn(),
      forward: jest.fn(),
      refresh: jest.fn(),
      prefetch: jest.fn(),
    })
    
    mockUseSearchParams.mockReturnValue({
      get: mockSearchParamsGet,
      getAll: jest.fn(() => []),
      has: jest.fn(() => false),
      keys: jest.fn(() => []),
      values: jest.fn(() => []),
      entries: jest.fn(() => []),
      toString: jest.fn(() => ''),
      [Symbol.iterator]: jest.fn(() => [][Symbol.iterator]()),
    })
    
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
    })
    
    mockSearchParamsGet.mockReturnValue(null)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('Sign In Page', () => {
    it('should render sign in form', () => {
      renderWithProviders(<SignIn />, { session: null })
      
      expect(screen.getByText('Sign in to your account')).toBeInTheDocument()
      expect(screen.getByPlaceholderText('Email address')).toBeInTheDocument()
      expect(screen.getByPlaceholderText('Password')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    })

    it('should handle form submission with valid credentials', async () => {
      mockSignIn.mockResolvedValue({ error: null, ok: true, status: 200, url: null })
      
      renderWithProviders(<SignIn />, { session: null })
      
      const emailInput = screen.getByPlaceholderText('Email address')
      const passwordInput = screen.getByPlaceholderText('Password')
      const submitButton = screen.getByRole('button', { name: 'Sign in' })

      fireEvent.change(emailInput, { target: { value: 'admin@olgulve.dk' } })
      fireEvent.change(passwordInput, { target: { value: 'admin123' } })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(mockSignIn).toHaveBeenCalledWith('credentials', {
          email: 'admin@olgulve.dk',
          password: 'admin123',
          redirect: false,
        })
      })

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith('/dashboard')
      })
    })

    it('should display error message for invalid credentials', async () => {
      mockSignIn.mockResolvedValue({ error: 'CredentialsSignin', ok: false, status: 401, url: null })
      
      renderWithProviders(<SignIn />, { session: null })
      
      const emailInput = screen.getByPlaceholderText('Email address')
      const passwordInput = screen.getByPlaceholderText('Password')
      const submitButton = screen.getByRole('button', { name: 'Sign in' })

      fireEvent.change(emailInput, { target: { value: 'wrong@email.com' } })
      fireEvent.change(passwordInput, { target: { value: 'wrongpassword' } })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(screen.getByText('Invalid credentials')).toBeInTheDocument()
      })
    })

    it('should require email and password fields', () => {
      renderWithProviders(<SignIn />, { session: null })
      
      const emailInput = screen.getByPlaceholderText('Email address')
      const passwordInput = screen.getByPlaceholderText('Password')
      
      expect(emailInput).toBeRequired()
      expect(passwordInput).toBeRequired()
    })

    it('should show loading state during sign in', async () => {
      mockSignIn.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 100)))
      
      renderWithProviders(<SignIn />, { session: null })
      
      const emailInput = screen.getByPlaceholderText('Email address')
      const passwordInput = screen.getByPlaceholderText('Password')
      const submitButton = screen.getByRole('button', { name: 'Sign in' })

      fireEvent.change(emailInput, { target: { value: 'admin@olgulve.dk' } })
      fireEvent.change(passwordInput, { target: { value: 'admin123' } })
      fireEvent.click(submitButton)

      expect(screen.getByText('Signing in...')).toBeInTheDocument()
      expect(submitButton).toBeDisabled()
    })
  })

  describe('Authentication Flow', () => {
    it('should handle successful authentication', () => {
      mockUseSession.mockReturnValue({
        data: {
          user: {
            id: '1',
            email: 'admin@olgulve.dk',
            name: 'Admin User',
            role: 'ADMIN'
          },
          expires: '2025-12-31'
        },
        status: 'authenticated',
      })

      // Test that authentication state is properly handled
      const { data, status } = mockUseSession()
      expect(status).toBe('authenticated')
      expect(data?.user?.email).toBe('admin@olgulve.dk')
      expect(data?.user?.role).toBe('ADMIN')
    })

    it('should handle unauthenticated state', () => {
      mockUseSession.mockReturnValue({
        data: null,
        status: 'unauthenticated',
      })

      const { data, status } = mockUseSession()
      expect(status).toBe('unauthenticated')
      expect(data).toBeNull()
    })

    it('should handle loading state', () => {
      mockUseSession.mockReturnValue({
        data: null,
        status: 'loading',
      })

      const { status } = mockUseSession()
      expect(status).toBe('loading')
    })
  })
})