/* eslint-disable */
const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files
  dir: './',
})

const customJestConfig = {
  displayName: 'web',
  testEnvironment: 'jsdom',
  
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // Handle CSS modules and styles
    '\\.module\\.(css|sass|scss)$': 'identity-obj-proxy',
    '^.+\\.module\\.(css|sass|scss)$': 'identity-obj-proxy',
    '\\.css$': 'identity-obj-proxy',
    '^.+\\.(css|sass|scss)$': 'identity-obj-proxy',
    
    // Handle static assets
    '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)$': '<rootDir>/__mocks__/fileMock.js',
  },

  testMatch: [
    '<rootDir>/**/*.{test,spec}.{js,jsx,ts,tsx}',
    '<rootDir>/__tests__/**/*.{test,spec}.{js,jsx,ts,tsx}'
  ],

  // Coverage configuration
  coverageDirectory: '../../coverage/apps/web',
  collectCoverageFrom: [
    'app/**/*.{js,jsx,ts,tsx}',
    'components/**/*.{js,jsx,ts,tsx}', 
    'lib/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/*.stories.{js,jsx,ts,tsx}',
    '!**/node_modules/**',
    '!app/layout.tsx',
    '!app/not-found.tsx',
    '!app/loading.tsx',
    '!app/error.tsx',
    '!**/__mocks__/**',
  ],

  coverageThreshold: {
    global: {
      branches: 60,
      functions: 60,
      lines: 60,
      statements: 60,
    },
  },

  coverageReporters: ['text', 'lcov', 'html', 'json-summary'],

  // Transform node_modules that need to be transformed
  transformIgnorePatterns: [
    'node_modules/(?!(next-auth|@auth|oauth|react-bootstrap|bootstrap|@radix-ui|lucide-react)/)',
  ],

  testEnvironmentOptions: {
    url: 'http://localhost:3004',
  },

  // Global test settings
  verbose: true,
  clearMocks: true,
  restoreMocks: true,
  
  // Timeout for tests
  testTimeout: 30000,
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig)