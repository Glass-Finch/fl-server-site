/**
 * Domain Validation Utilities
 *
 * Shared validation logic for domain input.
 * Used by: CommandLogPanel (frontend), API endpoints (backend)
 */

import { getTlds } from "@/config/tlds";

export interface DomainValidationResult {
  valid: boolean;
  error?: string;
  normalized?: string; // Normalized domain (lowercase, trimmed)
  label?: string; // Domain label (without TLD)
  tld?: string; // TLD (e.g., "online")
}

// Reserved domain labels that cannot be registered
const RESERVED_LABELS = new Set([
  "www",
  "mail",
  "ftp",
  "admin",
  "administrator",
  "root",
  "localhost",
  "test",
  "example",
]);

/**
 * Validate a domain label (the part before the TLD)
 *
 * Rules:
 * - Must be 3-63 characters
 * - Only lowercase alphanumeric and hyphens
 * - Cannot start or end with hyphen
 * - Cannot be reserved
 */
export function validateDomainLabel(label: string): DomainValidationResult {
  // Normalize
  const normalized = label.toLowerCase().trim();

  // Length check
  if (normalized.length < 3) {
    return { valid: false, error: "Domain must be at least 3 characters" };
  }
  if (normalized.length > 63) {
    return { valid: false, error: "Domain must be at most 63 characters" };
  }

  // Character check (alphanumeric and hyphens only)
  if (!/^[a-z0-9-]+$/.test(normalized)) {
    return {
      valid: false,
      error: "Domain can only contain letters, numbers, and hyphens",
    };
  }

  // Hyphen position check
  if (normalized.startsWith("-") || normalized.endsWith("-")) {
    return {
      valid: false,
      error: "Domain cannot start or end with a hyphen",
    };
  }

  // Reserved name check
  if (RESERVED_LABELS.has(normalized)) {
    return { valid: false, error: `"${normalized}" is a reserved name` };
  }

  return { valid: true, normalized, label: normalized };
}

/**
 * Validate a full domain name (label + TLD)
 *
 * Accepts:
 * - "cooldomain" → adds default TLD
 * - "cooldomain.online" → validates TLD
 */
export function validateDomain(
  input: string,
  allowedTlds?: string[]
): DomainValidationResult {
  const trimmed = input.toLowerCase().trim();
  const tlds = allowedTlds || getTlds();
  /* v8 ignore next -- @preserve Defensive: getTlds() always returns at least one TLD */
  const defaultTld = tlds[0] || "online";

  // Check if input includes a TLD
  const parts = trimmed.split(".");
  let label: string;
  let tld: string;

  if (parts.length === 1) {
    // No TLD provided, use default
    label = parts[0];
    tld = defaultTld;
  } else if (parts.length === 2) {
    // TLD provided
    label = parts[0];
    tld = parts[1];

    // Validate TLD is in allowed list
    if (!tlds.includes(tld)) {
      return {
        valid: false,
        error: `TLD ".${tld}" is not supported. Allowed: ${tlds.map((t) => `.${t}`).join(", ")}`,
      };
    }
  } else {
    // Too many dots
    return { valid: false, error: "Invalid domain format" };
  }

  // Validate the label
  const labelResult = validateDomainLabel(label);
  if (!labelResult.valid) {
    return labelResult;
  }

  const fullDomain = `${label}.${tld}`;
  return {
    valid: true,
    normalized: fullDomain,
    label,
    tld,
  };
}

/**
 * Parse a domain into its components
 * Does NOT validate - use validateDomain for validation
 */
export function parseDomainInput(input: string): {
  label: string;
  tld: string | null;
} {
  const trimmed = input.toLowerCase().trim();
  const parts = trimmed.split(".");

  if (parts.length === 1) {
    return { label: parts[0], tld: null };
  }

  return {
    label: parts.slice(0, -1).join("."),
    tld: parts[parts.length - 1],
  };
}

/**
 * Get autocomplete suggestion for a partial domain input
 * Returns the suggested completion or null
 */
export function getAutocompleteSuggestion(
  input: string,
  tlds?: string[]
): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const tldList = tlds || getTlds();
  /* v8 ignore next -- @preserve Defensive: getTlds() always returns at least one TLD */
  const defaultTld = tldList[0] || "online";

  // If already has a dot, check if TLD is complete
  if (trimmed.includes(".")) {
    const parts = trimmed.split(".");
    const partialTld = parts[parts.length - 1];

    // Find matching TLD
    const matchingTld = tldList.find((tld) => tld.startsWith(partialTld));
    if (matchingTld && matchingTld !== partialTld) {
      // Suggest completing the TLD
      return `${parts.slice(0, -1).join(".")}.${matchingTld}`;
    }
    return null;
  }

  // No dot yet, suggest adding default TLD
  return `${trimmed}.${defaultTld}`;
}
