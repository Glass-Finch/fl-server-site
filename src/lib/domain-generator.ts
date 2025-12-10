/**
 * Domain Name Generator
 *
 * Converts track names into domain candidates
 */

import { getTlds } from "@/config/tlds";

/**
 * Normalize a track name for use as a domain label
 * - Lowercase
 * - Remove all non-alphanumeric characters
 * - Collapse multiple spaces
 * - Limit to 10 characters
 */
export function normalizeTrackName(trackName: string): string {
  return trackName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "") // Remove non-alphanumeric except spaces
    .replace(/\s+/g, "") // Remove all spaces
    .slice(0, 10); // Max 10 chars
}

/**
 * Generate domain candidates for a track name
 *
 * @param trackName - The original track name from Spotify
 * @param tlds - Optional array of TLDs (defaults to env var TLDS)
 * @returns Array of domain candidates to try, in order of preference
 *
 * Strategy:
 * 1. Try base (first 5 chars) - e.g., "happy.online"
 * 2. If unavailable, try base9 as fallback - e.g., "happy9.online"
 *
 * The 9 suffix should always be available on .online TLD.
 * If it's not, an error will be logged.
 *
 * Example:
 * generateDomainCandidates("Happy Birthday")
 * => ["happy.online", "happy9.online"]
 */
export function generateDomainCandidates(
  trackName: string,
  tlds?: string[]
): string[] {
  const normalized = normalizeTrackName(trackName);

  // Minimum 3 characters required for a valid domain label
  if (normalized.length < 3) {
    console.warn(
      `Track name "${trackName}" normalized to "${normalized}" is too short (< 3 chars), skipping`
    );
    return [];
  }

  // Take first 5 chars as base (or full normalized if shorter)
  const base = normalized.slice(0, 5);
  const tldList = tlds || getTlds();

  // Generate candidates: base, then base9 as fallback
  // The 9 suffix should always be available on .online
  const candidates: string[] = [];
  const suffixes = ["", "9"];

  for (const suffix of suffixes) {
    for (const tld of tldList) {
      candidates.push(`${base}${suffix}.${tld}`);
    }
  }

  return candidates;
}

/**
 * Extract the label and TLD from a domain name
 */
export function parseDomain(domain: string): { label: string; tld: string } {
  const parts = domain.split(".");
  if (parts.length < 2) {
    throw new Error(`Invalid domain format: ${domain}`);
  }

  const tld = parts[parts.length - 1];
  const label = parts.slice(0, -1).join(".");

  return { label, tld };
}
