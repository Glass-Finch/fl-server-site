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
