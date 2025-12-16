/**
 * Shared utilities for API route handlers
 */

/**
 * Normalizes a domain parameter from route params.
 * - Converts to lowercase
 * - Trims whitespace
 * - Returns null for empty/undefined values
 *
 * @param rawDomain - The raw domain string from route params
 * @returns Normalized domain string or null if invalid
 */
export function normalizeDomainParam(
  rawDomain: string | undefined
): string | null {
  const domain = rawDomain?.toLowerCase().trim();
  return domain || null;
}
