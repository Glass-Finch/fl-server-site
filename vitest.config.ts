import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import dotenv from 'dotenv';

// Load env vars from .env.local for integration tests
dotenv.config({ path: '.env.local' });

export default defineConfig({
  plugins: [react()],
  test: {
    // Environment
    environment: 'node',

    // Test file patterns (supports both .ts and .tsx)
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'src/**/*.integration.test.ts'],
    exclude: ['node_modules', '.next', 'scripts'],

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: ['src/lib/**/*.ts', 'src/app/api/**/*.ts', 'src/config/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.test.tsx',
        'src/**/*.integration.test.ts',
        'src/app/page.tsx',
        'src/app/layout.tsx',
        'src/test/**/*',
      ],
      // Start with 0% thresholds - increase after tests are written
      thresholds: {
        statements: 0,
        branches: 0,
        functions: 0,
        lines: 0,
      },
    },

    // Global test setup
    setupFiles: ['./src/test/setup.ts'],

    // Enable global test functions (describe, it, expect)
    globals: true,

    // Timeout for async tests
    testTimeout: 30000, // 30 seconds for real API tests

    // Reporter for CI
    reporters: ['default'],
  },

  // Path aliases matching tsconfig
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
