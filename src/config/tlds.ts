/**
 * TLD Configuration
 *
 * Required env var:
 * - TLDS (comma-separated list, e.g., "online,site,xyz")
 */

/**
 * Get the list of TLDs to try, in order of preference
 */
export function getTlds(): string[] {
  const tldsEnv = process.env.TLDS;
  if (!tldsEnv) {
    // Default to cheap TLDs
    return ["online", "site"];
  }

  return tldsEnv
    .split(",")
    .map((tld) => tld.trim().toLowerCase())
    .filter((tld) => tld.length > 0);
}
