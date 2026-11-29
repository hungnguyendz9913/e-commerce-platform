const { readFileSync } = require('fs');

// Reading the SWC compilation config for the spec files
const swcJestConfig = JSON.parse(
  readFileSync(`${__dirname}/.spec.swcrc`, 'utf-8'),
);

// Disable .swcrc look-up by SWC core because we're passing in swcJestConfig ourselves
swcJestConfig.swcrc = false;

module.exports = {
  displayName: '@e-commerce-platform/api',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['@swc/jest', swcJestConfig],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: 'test-output/jest/coverage',
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.spec.ts', '!src/**/*.d.ts'],
  coverageReporters: ['text-summary', 'json-summary', 'lcov'],
  coverageThreshold: {
    // Jest applies global to files outside the separately gated domain directories.
    global: { statements: 64, branches: 41, functions: 48, lines: 64 },
    './src/app/auth/': {
      statements: 85,
      branches: 74,
      functions: 74,
      lines: 85,
    },
    './src/app/checkout/': {
      statements: 88,
      branches: 57,
      functions: 77,
      lines: 88,
    },
    './src/app/inventory/': {
      statements: 93,
      branches: 73,
      functions: 93,
      lines: 93,
    },
    './src/app/orders/': {
      statements: 67,
      branches: 39,
      functions: 58,
      lines: 67,
    },
    './src/app/vouchers/': {
      statements: 59,
      branches: 42,
      functions: 47,
      lines: 58,
    },
  },
};
