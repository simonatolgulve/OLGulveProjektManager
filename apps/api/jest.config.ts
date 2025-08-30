/* eslint-disable */
export default {
  displayName: 'api',
  testEnvironment: 'node',
  preset: 'ts-jest',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { 
      tsconfig: '<rootDir>/tsconfig.spec.json',
      isolatedModules: true,
    }],
  },
  moduleFileExtensions: ['ts', 'js', 'html', 'json'],
  moduleNameMapper: {
    '^@olgulve/shared/types$': '<rootDir>/../../libs/shared/types/src/index.ts',
    '^@olgulve/shared/validation$': '<rootDir>/../../libs/shared/validation/src/index.ts',
    '^@/test-utils$': '<rootDir>/src/test-utils',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(zod|@faker-js|uuid|nanoid)/)',
  ],
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  globalSetup: '<rootDir>/src/test-utils/global-setup.ts',
  globalTeardown: '<rootDir>/src/test-utils/global-teardown.ts',
  coverageDirectory: '../../coverage/apps/api',
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.test.ts',
    '!src/test-setup.ts',
    '!src/test-utils/**',
    '!src/**/*.d.ts',
    '!src/main.ts',
    '!src/**/__mocks__/**',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 75,
      lines: 75,
      statements: 75,
    },
  },
  coverageReporters: ['text', 'lcov', 'html', 'json-summary', 'clover'],
  testMatch: [
    '<rootDir>/src/**/*.{test,spec}.ts',
    '<rootDir>/src/**/__tests__/**/*.{test,spec}.ts'
  ],
  testPathIgnorePatterns: [
    '<rootDir>/node_modules/',
    '<rootDir>/dist/',
    '<rootDir>/src/test-utils/',
  ],
  roots: ['<rootDir>/src'],
  maxWorkers: process.env.CI ? 2 : '50%',
  verbose: true,
  detectOpenHandles: true,
  forceExit: true,
  bail: process.env.CI ? 1 : 0,
  // Test categorization
  runner: 'jest-runner',
  testTimeout: 30000,
  // Performance optimizations
  cache: true,
  cacheDirectory: '<rootDir>/.jest-cache',
  // Test environment variables
  testEnvironmentOptions: {
    NODE_ENV: 'test',
  },
};