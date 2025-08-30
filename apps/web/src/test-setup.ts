import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Mock NextAuth
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({
    data: null,
    status: 'unauthenticated'
  })),
  signIn: vi.fn(),
  signOut: vi.fn(),
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
}))

// Mock Next.js navigation hooks
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  })),
  usePathname: vi.fn(() => '/'),
  useSearchParams: vi.fn(() => ({
    get: vi.fn(() => null),
    getAll: vi.fn(() => []),
    has: vi.fn(() => false),
    keys: vi.fn(() => []),
    values: vi.fn(() => []),
    entries: vi.fn(() => []),
    toString: vi.fn(() => ''),
    [Symbol.iterator]: vi.fn(() => [][Symbol.iterator]()),
  })),
  redirect: vi.fn(),
  notFound: vi.fn(),
}))

// Mock Next.js Link component
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => {
    return React.createElement('a', { href, ...props }, children)
  }
}))

// Mock Next.js Image component
vi.mock('next/image', () => ({
  default: ({ src, alt, ...props }: any) => {
    return React.createElement('img', { src, alt, ...props })
  }
}))

// Mock i18n hook
vi.mock('@/lib/i18n', () => ({
  useTranslation: vi.fn(() => ({
    t: vi.fn((key: string) => {
      // Return English versions for test consistency
      const translations: Record<string, string> = {
        'loading': 'Loading',
        'loading_leads': 'Loading leads...',
        'sales_leads': 'Sales Leads',
        'manage_sales_leads': 'Manage your sales leads and pipeline',
        'add_new_lead': 'Add New Lead',
        'no_leads_found': 'No leads found',
        'start_by_adding_lead': 'Start by adding your first lead to begin managing your sales pipeline.',
        'name': 'Name',
        'email': 'Email',
        'phone': 'Phone',
        'company': 'Company',
        'status': 'Status',
        'created': 'Created',
        'actions': 'Actions',
        'view': 'View',
        'edit': 'Edit',
        'status_new': 'New',
        'status_contacted': 'Contacted',
        'status_qualified': 'Qualified',
        'status_proposal': 'Proposal',
        'status_negotiation': 'Negotiation',
        'status_closed_won': 'Closed Won',
        'status_closed_lost': 'Closed Lost',
        'error_loading_leads': 'Error loading leads',
        'welcome_back_greeting': 'Welcome back! 👋',
        'dashboard_overview_subtitle': 'Here is an overview of your recent activities and important metrics.',
        'user_information': 'User Information',
        'role': 'Role',
        'last_updated': 'Last updated',
        'project_workspace': 'Project Workspace',
        'sign_in': 'Sign In',
        'sign_out': 'Sign Out'
      }
      return translations[key] || key
    }),
    language: 'en'
  }))
}))

// Mock Layout components
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: function MockAppLayout({ children }: { children: React.ReactNode }) {
    return React.createElement('div', { 'data-testid': 'app-layout' }, children)
  }
}))

vi.mock('@/components/layout/AppNavigation', () => ({
  AppNavigation: function MockAppNavigation() {
    return React.createElement('nav', { 'data-testid': 'app-navigation' }, 'Navigation')
  }
}))

// Mock Lead Modal component
vi.mock('@/app/dashboard/sales-leads/components/LeadModal', () => ({
  LeadModal: function MockLeadModal({ show, onClose, onSuccess }: any) {
    return show ? React.createElement('div', { 
      'data-testid': 'lead-modal',
      onClick: () => {
        onSuccess?.({ id: 'test-lead', firstName: 'Test', lastName: 'User' })
        onClose?.()
      }
    }, 'Lead Modal') : null
  }
}))

// Mock fetch globally
global.fetch = vi.fn()

// Import Web API polyfills
import 'whatwg-fetch'

// Mock Web APIs for Node.js test environment
Object.assign(global, {
  Request: global.Request || class Request {
    constructor(public url: string, public init?: any) {}
    json() { return Promise.resolve({}) }
    text() { return Promise.resolve('') }
    headers = new Map()
  },
  Response: global.Response || class Response {
    constructor(public body?: any, public init?: any) {}
    json() { return Promise.resolve(this.body) }
    text() { return Promise.resolve(this.body) }
    ok = true
    status = 200
    headers = new Map()
  },
  Headers: global.Headers || Map,
})

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

// Mock IntersectionObserver
global.IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}))

// Mock ResizeObserver
global.ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}))

// Console warnings suppression for cleaner test output
const originalConsoleWarn = console.warn
beforeAll(() => {
  console.warn = (...args: any[]) => {
    if (
      typeof args[0] === 'string' &&
      (args[0].includes('Your app (or one of its dependencies) is using an outdated JSX transform') ||
       args[0].includes('componentWillReceiveProps') ||
       args[0].includes('componentWillUpdate'))
    ) {
      return
    }
    originalConsoleWarn(...args)
  }
})

afterAll(() => {
  console.warn = originalConsoleWarn
})