const config = require('./jest.config.cts');
module.exports = {
  ...config,
  rootDir: __dirname,
  coverageThreshold: {}, // Mutation score is a separate gate; normal Jest retains coverage floors.
  collectCoverage: false,
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  moduleNameMapper: {
    '^@e-commerce-platform/database$':
      '<rootDir>/../../libs/infrastructure/database/dist/index.js',
    '^@e-commerce-platform/api-contracts$':
      '<rootDir>/../../libs/api/contracts/dist/index.js',
    '^@e-commerce-platform/api-common$':
      '<rootDir>/../../libs/api/common/dist/index.js',
    '^@e-commerce-platform/types$':
      '<rootDir>/../../libs/shared/types/dist/index.js',
    '^@e-commerce-platform/utils$':
      '<rootDir>/../../libs/shared/utils/dist/index.js',
  },
};
