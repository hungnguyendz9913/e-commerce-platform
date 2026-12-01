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
    global: { statements: 76, branches: 55, functions: 60, lines: 76 },
    './src/app/payments/': {
      statements: 88,
      branches: 74,
      functions: 88,
      lines: 91,
    },
    './src/app/payments/payment.service.ts': {
      statements: 98,
      branches: 85,
      functions: 100,
      lines: 100,
    },
    './src/app/payments/mock-payment.provider.ts': {
      statements: 100,
      branches: 95,
      functions: 100,
      lines: 100,
    },
    './src/app/auth/': {
      statements: 86,
      branches: 75,
      functions: 75,
      lines: 86,
    },
    './src/app/checkout/': {
      statements: 91,
      branches: 61,
      functions: 79,
      lines: 91,
    },
    './src/app/inventory/': {
      statements: 94,
      branches: 74,
      functions: 94,
      lines: 94,
    },
    './src/app/orders/': {
      statements: 72,
      branches: 45,
      functions: 65,
      lines: 72,
    },
    './src/app/vouchers/': {
      statements: 60,
      branches: 43,
      functions: 48,
      lines: 59,
    },
  },
};
