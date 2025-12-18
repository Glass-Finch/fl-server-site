/**
 * Test Helper Utilities
 *
 * Common test patterns extracted for reuse.
 */

import { expect } from "vitest";

/**
 * Test that an API returns a specific error response
 */
export async function expectApiError(
  response: Response,
  expectedStatus: number,
  expectedError: string | RegExp
): Promise<void> {
  expect(response.status).toBe(expectedStatus);
  const json = await response.json();

  if (typeof expectedError === "string") {
    expect(json.error).toBe(expectedError);
  } else {
    expect(json.error).toMatch(expectedError);
  }
}

/**
 * Test that an API returns a success response
 */
export async function expectApiSuccess<T = unknown>(
  response: Response,
  expectedStatus = 200
): Promise<T> {
  expect(response.status).toBe(expectedStatus);
  const json = await response.json();
  expect(json.success).toBe(true);
  return json as T;
}

/**
 * Test that an API returns unauthorized (401)
 */
export async function expectUnauthorized(response: Response): Promise<void> {
  await expectApiError(response, 401, "Unauthorized");
}

/**
 * Test that an API returns bad request (400) for missing field
 */
export async function expectMissingParam(
  response: Response,
  paramName: string
): Promise<void> {
  await expectApiError(response, 400, `Missing ${paramName} parameter`);
}

/**
 * Generate test cases for env var validation
 * Use with it.each() for DRY env var tests
 */
export function envVarTestCases(
  envVars: string[]
): Array<{ envVar: string; remaining: string[] }> {
  return envVars.map((envVar) => ({
    envVar,
    remaining: envVars.filter((v) => v !== envVar),
  }));
}

/**
 * Setup env vars for a test, returning cleanup function
 */
export function setupEnvVars(
  vars: Record<string, string>,
  vi: { stubEnv: (key: string, value: string) => void }
): void {
  Object.entries(vars).forEach(([key, value]) => {
    vi.stubEnv(key, value);
  });
}

/**
 * Common error response test pattern
 * Returns test cases for it.each()
 */
export function httpErrorTestCases(): Array<{
  name: string;
  status: number;
  expectedError: string;
}> {
  return [
    { name: "401 Unauthorized", status: 401, expectedError: "API request failed" },
    { name: "403 Forbidden", status: 403, expectedError: "API request failed" },
    { name: "429 Rate Limited", status: 429, expectedError: "API request failed" },
    { name: "500 Server Error", status: 500, expectedError: "API request failed" },
  ];
}
