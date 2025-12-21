/**
 * Global Test Setup
 *
 * This file runs before all tests and sets up:
 * - Environment variables for testing
 * - Global mocks and cleanup
 * - DOM matchers for testing-library
 */

import { beforeAll, afterEach, afterAll, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

// Mock matchMedia for jsdom (needed for responsive component tests)
// Only define if window exists (jsdom environment)
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

// Set up test environment variables BEFORE any modules load
beforeAll(() => {
  // Safety first - DRY_RUN should always be true in tests
  vi.stubEnv("DRY_RUN", "true");
  vi.stubEnv("NODE_ENV", "test");

  // Budget limits (safe defaults)
  vi.stubEnv("MAX_COST_PER_DOMAIN_USD", "5");
  vi.stubEnv("MAX_DAILY_SPEND_USD", "20");
  vi.stubEnv("MAX_DAILY_DOMAINS", "10");

  // TLD configuration
  vi.stubEnv("TLDS", "online");

  // Security - fake sync secret for auth tests
  vi.stubEnv("SYNC_SECRET", "test-sync-secret");
});

// Reset mocks between tests to prevent test pollution
afterEach(() => {
  vi.clearAllMocks();
});

// Clean up after all tests
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
