export default {
  $schema: './node_modules/@stryker-mutator/core/schema/stryker-schema.json',
  testRunner: 'jest',
  plugins: ['@stryker-mutator/jest-runner'],
  jest: {
    projectType: 'custom',
    configFile: 'apps/api/jest.mutation.config.cjs',
    enableFindRelatedTests: true,
  },
  mutate: [
    'apps/api/src/app/checkout/checkout-cart.validator.ts',
    'apps/api/src/app/checkout/checkout-totals.service.ts',
    'apps/api/src/app/payments/payment-state.ts',
    'apps/api/src/app/payments/mock-payment.provider.ts',
  ],
  coverageAnalysis: 'perTest',
  concurrency: 2,
  timeoutMS: 10000,
  thresholds: { high: 90, low: 80, break: 80 },
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'test-output/mutation/index.html' },
  jsonReporter: { fileName: 'test-output/mutation/mutation.json' },
  tempDirName: '.stryker-tmp',
};
