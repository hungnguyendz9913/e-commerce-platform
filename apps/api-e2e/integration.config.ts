import { defineConfig } from '@playwright/test';
import { register } from '@swc-node/register/register';
import { ModuleKind, ScriptTarget } from 'typescript';

register(
  {
    target: ScriptTarget.ES2022,
    module: ModuleKind.CommonJS,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
    esModuleInterop: true,
  },
  { exts: ['.ts', '.tsx'] },
);

const reports = './test-output/integration';

export default defineConfig({
  testDir: './src/integration',
  globalSetup: './src/integration/support/global-setup.ts',
  build: {
    external: ['apps/api/src/**/*.ts', 'libs/**/dist/**/*.js'],
  },
  // Match Nest's SWC-loaded imports so each shared module has one provider identity.
  tsconfig: './tsconfig.integration.json',
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  outputDir: `${reports}/output`,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${reports}/html`, open: 'never' }],
    ['junit', { outputFile: `${reports}/junit.xml` }],
  ],
  use: { trace: 'retain-on-failure' },
});
