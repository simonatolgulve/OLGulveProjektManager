import { render, screen } from '@testing-library/react'
import { redirect } from 'next/navigation'

// Mock the auth function
jest.mock('@/lib/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
}))

// Import after mocking
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import Dashboard from '../app/dashboard/page'

const mockAuth = auth as jest.MockedFunction<typeof auth>
const mockRedirect = redirect as jest.MockedFunction<typeof redirect>

describe('Dashboard', () => {
  afterEach(() => {
    jest.clearAllMocks()
  })

  it('should render dashboard for authenticated user', async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: '1',
        email: 'admin@olgulve.dk',
        name: 'Admin User',
        role: 'ADMIN'
      },
      expires: '2025-12-31'
    })

    render(await Dashboard())

    expect(screen.getByText('Dashboard')).toBeInTheDocument()
    expect(screen.getByText('Welcome to OL Gulve Project Manager')).toBeInTheDocument()
    expect(screen.getByText('User Information')).toBeInTheDocument()
    expect(screen.getByText('Email: admin@olgulve.dk')).toBeInTheDocument()
    expect(screen.getByText('Name: Admin User')).toBeInTheDocument()
    expect(screen.getByText('Role: ADMIN')).toBeInTheDocument()
    expect(screen.getByText('Sign out')).toBeInTheDocument()
  })

  it('should redirect to sign in for unauthenticated user', async () => {
    mockAuth.mockResolvedValue(null)

    // This will throw due to redirect, which is expected
    try {
      await Dashboard()
    } catch (error) {
      // Expected to throw due to redirect
    }

    expect(mockRedirect).toHaveBeenCalledWith('/auth/signin')
  })

  it('should display user information correctly', async () => {
    const testUser = {
      id: '2',
      email: 'user@olgulve.dk',
      name: 'Test User',
      role: 'USER'
    }

    mockAuth.mockResolvedValue({
      user: testUser,
      expires: '2025-12-31'
    })

    render(await Dashboard())

    expect(screen.getByText(`Email: ${testUser.email}`)).toBeInTheDocument()
    expect(screen.getByText(`Name: ${testUser.name}`)).toBeInTheDocument()
    expect(screen.getByText(`Role: ${testUser.role}`)).toBeInTheDocument()
  })
})