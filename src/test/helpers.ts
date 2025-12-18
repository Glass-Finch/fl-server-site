/**
 * Test Helpers
 *
 * Utility functions for testing Next.js API routes and other components.
 *
 * New utilities are in:
 * - @/test/utils (mock-setup, request-builders, test-helpers)
 * - @/test/fixtures (data fixtures)
 */

// Re-export new utilities for convenience
export * from "./fixtures";
export * from "./utils";

import { NextRequest } from 'next/server';

/**
 * Create a NextRequest for testing API routes
 */
export function createTestRequest(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): NextRequest {
  const { method = 'GET', headers = {}, body } = options;

  return new NextRequest(new URL(url, 'http://localhost'), {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/**
 * Create an authenticated request with SYNC_SECRET
 */
export function createAuthenticatedRequest(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): NextRequest {
  return createTestRequest(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.SYNC_SECRET || 'test-sync-secret'}`,
      ...options.headers,
    },
  });
}

/**
 * Helper to parse JSON response from NextResponse
 */
export async function parseResponse<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

/**
 * Wait for a specified number of milliseconds
 * Useful for rate-limited API tests
 */
export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
