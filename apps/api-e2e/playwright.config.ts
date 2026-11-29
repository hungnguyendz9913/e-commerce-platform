import { defineConfig } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { register } from '@swc-node/register/register';
import * as ts from 'typescript';

register(
  {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
    esModuleInterop: true,
  },
  {
    exts: ['.ts', '.tsx'],
  },
);

export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src/api' }),
  build: {
    external: ['apps/api/src/**/*.ts', 'libs/**/dist/**/*.js'],
  },
  tsconfig: './tsconfig.json',
  fullyParallel: false,
  retries: 0,
  outputDir: './test-output/playwright/output',
  reporter: [
    ['list'],
    [
      'html',
      { outputFolder: './test-output/playwright/report', open: 'never' },
    ],
    ['junit', { outputFile: './test-output/playwright/junit.xml' }],
  ],
  use: {
    trace: 'retain-on-failure',
  },
});
