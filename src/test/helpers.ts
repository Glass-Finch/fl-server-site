/**
 * Test Helpers
 *
 * Utility functions for testing Next.js API routes and other components.
 */

// Re-export fixtures for convenience
export * from "./fixtures";

/**
 * Create a mock fetch Response object for testing
 * Used to mock global.fetch in tests
 */
export function createMockResponse(
  data: unknown,
  ok = true,
  status = 200
): Response {
  return {
    ok,
    status,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  } as Response;
}

/**
 * Create a domain fixture for testing
 * Provides default values that can be overridden
 *
 * Note: This is a simpler version than the one in fixtures/index.ts.
 * It doesn't include id or created_at fields, making it suitable for
 * tests that don't need those fields.
 */
export function createDomainFixture(overrides: Partial<{
  domain: string;
  label: string;
  tld: string;
  cost_usd: number;
  track_id: string;
  track_name: string;
  disabled: boolean;
  redirect_to: string | null;
  vercel_domain_added: boolean;
  vercel_verified: boolean;
  vercel_nameservers_set: boolean;
  verification_txt_host: string | null;
  verification_txt_value: string | null;
  verification_attempts: number;
  last_error: string | null;
}> = {}) {
  return {
    domain: "test.online",
    label: "test",
    tld: "online",
    cost_usd: 2.99,
    track_id: "track123",
    track_name: "Test Song",
    disabled: false,
    redirect_to: null,
    vercel_domain_added: false,
    vercel_verified: false,
    vercel_nameservers_set: false,
    verification_txt_host: null,
    verification_txt_value: null,
    verification_attempts: 0,
    last_error: null,
    ...overrides,
  };
}
