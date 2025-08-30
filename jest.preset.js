const { getJestProjects } = require('@nx/jest');

module.exports = {
  projects: getJestProjects(),
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapping: {
    '^@/(.*)$': '<rootDir>/$1',
  },
};