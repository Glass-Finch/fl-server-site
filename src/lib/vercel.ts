/**
 * Vercel API Client
 *
 * Required env vars:
 * - VERCEL_TOKEN
 * - TARGET_PROJECT_ID
 * - VERCEL_TEAM_ID (optional)
 *
 * Documentation: https://vercel.com/docs/rest-api
 */

const VERCEL_API_BASE = "https://api.vercel.com";

// Vercel nameservers
export const VERCEL_NAMESERVERS = [
  "ns1.vercel-dns.com",
  "ns2.vercel-dns.com",
];

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface VercelVerification {
  type: string;
  domain: string;
  value: string;
  reason: string;
}

export interface AddDomainResult {
  name: string;
  apexName: string;
  projectId: string;
  verified: boolean;
  verification?: VercelVerification[];
}

export interface VerifyDomainResult {
  name: string;
  verified: boolean;
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

function getCredentials(): { token: string; projectId: string; teamId?: string } {
  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.TARGET_PROJECT_ID;
  const teamId = process.env.VERCEL_TEAM_ID;

  if (!token) {
    throw new Error("Missing VERCEL_TOKEN");
  }

  if (!projectId) {
    throw new Error("Missing TARGET_PROJECT_ID");
  }

  return { token, projectId, teamId };
}

function buildUrl(path: string, teamId?: string): string {
  const url = new URL(path, VERCEL_API_BASE);
  if (teamId) {
    url.searchParams.set("teamId", teamId);
  }
  return url.toString();
}

// -----------------------------------------------------------------------------
// API Methods
// -----------------------------------------------------------------------------

/**
 * Add a domain to the target Vercel project
 *
 * Returns the domain with verification challenges if not yet verified
 */
export async function addDomainToProject(
  domain: string
): Promise<AddDomainResult> {
  const { token, projectId, teamId } = getCredentials();

  const url = buildUrl(`/v10/projects/${projectId}/domains`, teamId);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name: domain }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Vercel API error ${response.status}: ${error}`);
  }

  return response.json();
}

/**
 * Verify a domain that was previously added
 *
 * This should be called after the TXT verification record has been added
 */
export async function verifyDomain(domain: string): Promise<VerifyDomainResult> {
  const { token, projectId, teamId } = getCredentials();

  const url = buildUrl(
    `/v9/projects/${projectId}/domains/${domain}/verify`,
    teamId
  );

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Vercel verify error ${response.status}: ${error}`);
  }

  return response.json();
}

/**
 * Get the status of a domain in the project
 */
export async function getDomainStatus(
  domain: string
): Promise<AddDomainResult | null> {
  const { token, projectId, teamId } = getCredentials();

  const url = buildUrl(`/v9/projects/${projectId}/domains/${domain}`, teamId);

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Vercel status error ${response.status}: ${error}`);
  }

  return response.json();
}

/**
 * Remove a domain from the project
 */
export async function removeDomain(domain: string): Promise<void> {
  const { token, projectId, teamId } = getCredentials();

  const url = buildUrl(`/v9/projects/${projectId}/domains/${domain}`, teamId);

  const response = await fetch(url, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok && response.status !== 404) {
    const error = await response.text();
    throw new Error(`Vercel remove error ${response.status}: ${error}`);
  }
}

/**
 * Parse the TXT verification info from a Vercel add domain response
 */
export function parseVerificationInfo(
  result: AddDomainResult
): { host: string; value: string } | null {
  if (!result.verification || result.verification.length === 0) {
    return null;
  }

  const txtVerification = result.verification.find((v) => v.type === "TXT");
  if (!txtVerification) {
    return null;
  }

  // The domain field contains the full host (e.g., "_vercel.example.online")
  // We need to extract just the host part for NameSilo
  const hostParts = txtVerification.domain.split(".");
  const host = hostParts[0]; // e.g., "_vercel"

  return {
    host,
    value: txtVerification.value,
  };
}
