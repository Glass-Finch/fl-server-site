/**
 * NameSilo API Client
 *
 * Required env var:
 * - NAMESILO_API_KEY
 *
 * Documentation: https://www.namesilo.com/api-reference
 */

import psl from "psl";
import { VERCEL_IP } from "./constants";

const NAMESILO_API_BASE = "https://www.namesilo.com/api";

// Rate limiting: 1 request per second
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL_MS = 1000;

// Retry configuration for rate limit errors (code 210)
// NOTE: Retry logic is only applied to READ operations (checkAvailability, listOwnedDomains,
// getDomainInfo, getDnsRecords). Write operations (registerDomain, addDnsRecord, setVercelARecord)
// intentionally do NOT retry because they cost money or mutate state.
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 2000;

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface NameSiloApiResponse {
  reply: {
    code: number | string;
    detail: string;
    [key: string]: unknown;
  };
}

async function rateLimitedFetch(url: string): Promise<Response> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;

  if (timeSinceLastRequest < MIN_REQUEST_INTERVAL_MS) {
    await delay(MIN_REQUEST_INTERVAL_MS - timeSinceLastRequest);
  }

  lastRequestTime = Date.now();
  return fetch(url);
}

/**
 * Fetch with retry logic for NameSilo rate limit errors (code 210)
 * Uses exponential backoff: 2s, 4s, 8s
 */
async function fetchWithRetry(url: string): Promise<NameSiloApiResponse> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const response = await rateLimitedFetch(url);

    if (!response.ok) {
      throw new Error(`NameSilo API error: ${response.status}`);
    }

    const data: NameSiloApiResponse = await response.json();

    // Code 210 = rate limit exceeded
    if (String(data.reply.code) === "210" && attempt < MAX_RETRIES) {
      const retryDelay = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt);
      console.log(
        `NameSilo rate limit (210), retrying in ${retryDelay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`
      );
      await delay(retryDelay);
      continue;
    }

    return data;
  }

  /* v8 ignore next -- @preserve TypeScript requires return path after loop */
  throw new Error("NameSilo rate limit exceeded after max retries");
}

function getApiKey(): string {
  const key = process.env.NAMESILO_API_KEY;
  if (!key) {
    throw new Error("Missing NAMESILO_API_KEY");
  }
  return key;
}

/**
 * Extract the registrable (root) domain from a full domain name.
 * Handles multi-part TLDs like .co.uk, .com.au correctly.
 *
 * @param domain - Full domain like "www.example.co.uk" or "_vercel.example.com"
 * @returns Root domain like "example.co.uk" or "example.com"
 * @throws Error if domain cannot be parsed
 */
export function getRootDomain(domain: string): string {
  const rootDomain = psl.get(domain);

  if (rootDomain === null) {
    // psl.get returns null for invalid/unrecognized TLDs
    // Fall back to naive parsing (last two parts) for unknown TLDs
    const parts = domain.split(".");
    if (parts.length < 2) {
      throw new Error(`Invalid domain: ${domain}`);
    }
    return parts.slice(-2).join(".");
  }

  return rootDomain;
}

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface AvailableDomain {
  domain: string;
  price: number;
  renew: number;
  premium: number; // 0 or 1
  duration: number;
}

export interface AvailabilityResult {
  code: number;
  detail: string;
  available: AvailableDomain[];
  unavailable: string[];
}

export interface RegistrationResult {
  code: string;
  detail: string;
  message?: string;
  domain?: string;
  order_amount?: string;
}

interface NameSiloDomainInfo {
  domain: string;
  price: number | string;
  renew: number | string;
  premium: number | string;
  duration: number | string;
}

// NameSilo API response structure varies:
// - Single domain: available.domain is an object
// - Multiple domains: available is an array directly
interface NameSiloResponse {
  reply: {
    code: number | string;
    detail: string;
    // Multiple domains: array of domain info
    // Single domain: object with .domain property containing domain info
    available?: NameSiloDomainInfo[] | { domain: NameSiloDomainInfo | NameSiloDomainInfo[] };
    unavailable?: string[] | { domain: string | string[] };
    message?: string;
    order_amount?: string;
  };
}

// -----------------------------------------------------------------------------
// API Methods
// -----------------------------------------------------------------------------

/**
 * Check availability of multiple domains
 * Batches up to 200 domains per request (API limit)
 */
export async function checkAvailability(domains: string[]): Promise<AvailabilityResult> {
  const apiKey = getApiKey();

  // NameSilo accepts comma-separated domains
  const domainsParam = domains.slice(0, 200).join(",");
  const url = `${NAMESILO_API_BASE}/checkRegisterAvailability?version=1&type=json&key=${apiKey}&domains=${encodeURIComponent(domainsParam)}`;

  const data = (await fetchWithRetry(url)) as NameSiloResponse;
  const reply = data.reply;

  // Code 300 is success - can be number or string depending on API response
  if (String(reply.code) !== "300") {
    throw new Error(`NameSilo error ${reply.code}: ${reply.detail}`);
  }

  // Parse available domains
  // Response format varies:
  // - Multiple domains: reply.available is an array
  // - Single domain: reply.available.domain is an object
  const available: AvailableDomain[] = [];
  if (reply.available) {
    let availableList: NameSiloDomainInfo[];

    if (Array.isArray(reply.available)) {
      // Multiple domains: available is directly an array
      availableList = reply.available;
    } else if (reply.available.domain) {
      // Single domain: available.domain is an object or array
      availableList = Array.isArray(reply.available.domain)
        ? reply.available.domain
        : [reply.available.domain];
    } else {
      availableList = [];
    }

    for (const d of availableList) {
      available.push({
        domain: d.domain,
        price: typeof d.price === "number" ? d.price : parseFloat(String(d.price)),
        renew: typeof d.renew === "number" ? d.renew : parseFloat(String(d.renew)),
        premium: typeof d.premium === "number" ? d.premium : parseInt(String(d.premium), 10),
        duration: typeof d.duration === "number" ? d.duration : parseInt(String(d.duration), 10),
      });
    }
  }

  // Parse unavailable domains
  // Same format variability as available
  let unavailable: string[] = [];
  if (reply.unavailable) {
    if (Array.isArray(reply.unavailable)) {
      // Multiple domains: unavailable is directly an array of strings
      unavailable = reply.unavailable;
    } else if (reply.unavailable.domain) {
      // Single domain: unavailable.domain is a string or array
      unavailable = Array.isArray(reply.unavailable.domain)
        ? reply.unavailable.domain
        : [reply.unavailable.domain];
    }
  }

  return {
    code: typeof reply.code === "number" ? reply.code : parseInt(String(reply.code), 10),
    detail: reply.detail,
    available,
    unavailable,
  };
}

/**
 * Register a domain for 1 year
 */
export async function registerDomain(domain: string): Promise<RegistrationResult> {
  const apiKey = getApiKey();

  const url = `${NAMESILO_API_BASE}/registerDomain?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}&years=1&private=0&auto_renew=0`;

  const response = await rateLimitedFetch(url);

  if (!response.ok) {
    throw new Error(`NameSilo API error: ${response.status}`);
  }

  const data: NameSiloResponse = await response.json();
  const reply = data.reply;

  return {
    code: String(reply.code),
    detail: reply.detail,
    message: reply.message,
    domain: domain,
    order_amount: reply.order_amount,
  };
}

// NameSilo rejects any TTL under an hour (error 280: "must be between 3600 and 2592000").
export const NAMESILO_MIN_TTL_SECONDS = 3600;

/**
 * Add a DNS record to a domain
 * Used for Vercel TXT verification
 */
export async function addDnsRecord(
  domain: string,
  recordType: string,
  host: string,
  value: string,
  ttl: number = NAMESILO_MIN_TTL_SECONDS
): Promise<void> {
  const apiKey = getApiKey();

  // Extract the root domain (e.g., "example.com" from "_vercel.example.com")
  // Uses psl to correctly handle multi-part TLDs like .co.uk
  const rootDomain = getRootDomain(domain);

  const url =
    `${NAMESILO_API_BASE}/dnsAddRecord?version=1&type=json&key=${apiKey}` +
    `&domain=${encodeURIComponent(rootDomain)}` +
    `&rrtype=${encodeURIComponent(recordType)}` +
    `&rrhost=${encodeURIComponent(host)}` +
    `&rrvalue=${encodeURIComponent(value)}` +
    `&rrttl=${ttl}`;

  const response = await rateLimitedFetch(url);

  if (!response.ok) {
    throw new Error(`NameSilo DNS API error: ${response.status}`);
  }

  const data: NameSiloResponse = await response.json();

  if (data.reply.code !== "300") {
    throw new Error(`NameSilo DNS error ${data.reply.code}: ${data.reply.detail}`);
  }
}

/**
 * Update the A record for a domain to point to Vercel's IP
 * This is the preferred method (instead of changing nameservers)
 * @returns { added: boolean, message: string } - Whether a new record was added
 */
export async function setVercelARecord(
  domain: string
): Promise<{ added: boolean; message: string }> {
  const apiKey = getApiKey();

  // First, get existing DNS records
  const listUrl = `${NAMESILO_API_BASE}/dnsListRecords?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}`;
  const listResponse = await rateLimitedFetch(listUrl);

  if (!listResponse.ok) {
    throw new Error(`NameSilo DNS list error: ${listResponse.status}`);
  }

  interface DnsRecord {
    record_id: string;
    type: string;
    host: string;
    value: string;
  }

  interface DnsListResponse {
    reply: {
      code: string | number;
      detail: string;
      resource_record?: DnsRecord[];
    };
  }

  const listData: DnsListResponse = await listResponse.json();

  if (String(listData.reply.code) !== "300") {
    throw new Error(`NameSilo DNS list error ${listData.reply.code}: ${listData.reply.detail}`);
  }

  // Find and delete any existing root A records (not pointing to Vercel)
  // NameSilo uses "@" for root domain records, not the full domain name
  const records = listData.reply.resource_record || [];
  for (const record of records) {
    const isRootARecord = record.type === "A" && (record.host === "@" || record.host === domain);
    if (isRootARecord && record.value !== VERCEL_IP) {
      console.log(`Deleting old A record: ${record.value} (record_id: ${record.record_id})`);
      const deleteUrl = `${NAMESILO_API_BASE}/dnsDeleteRecord?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}&rrid=${record.record_id}`;
      const deleteResponse = await rateLimitedFetch(deleteUrl);

      if (!deleteResponse.ok) {
        throw new Error(`Failed to delete A record ${record.value}: HTTP ${deleteResponse.status}`);
      }

      interface DeleteResponse {
        reply: { code: string | number; detail: string };
      }
      const deleteData: DeleteResponse = await deleteResponse.json();
      if (String(deleteData.reply.code) !== "300") {
        throw new Error(
          `Failed to delete A record ${record.value}: ${deleteData.reply.code} - ${deleteData.reply.detail}`
        );
      }
      console.log(`Deleted old A record: ${record.value}`);
    }
  }

  // Check if Vercel A record already exists
  // NameSilo uses "@" for root domain records
  const hasVercelRecord = records.some(
    (r) => r.type === "A" && (r.host === "@" || r.host === domain) && r.value === VERCEL_IP
  );

  if (!hasVercelRecord) {
    // Add new A record pointing to Vercel
    const addUrl =
      `${NAMESILO_API_BASE}/dnsAddRecord?version=1&type=json&key=${apiKey}` +
      `&domain=${encodeURIComponent(domain)}` +
      `&rrtype=A` +
      `&rrhost=` +
      `&rrvalue=${VERCEL_IP}` +
      `&rrttl=${NAMESILO_MIN_TTL_SECONDS}`;

    const addResponse = await rateLimitedFetch(addUrl);

    if (!addResponse.ok) {
      throw new Error(`NameSilo DNS add error: ${addResponse.status}`);
    }

    const addData: NameSiloResponse = await addResponse.json();

    if (String(addData.reply.code) !== "300") {
      throw new Error(`NameSilo DNS add error ${addData.reply.code}: ${addData.reply.detail}`);
    }

    console.log(`Added A record: ${domain} -> ${VERCEL_IP}`);

    // Verify only Vercel A record exists
    await verifyOnlyVercelARecord(domain, apiKey);

    return { added: true, message: `Added A record: ${domain} -> ${VERCEL_IP}` };
  } else {
    console.log(`A record already points to Vercel: ${domain}`);

    // Still verify no stale A records exist
    await verifyOnlyVercelARecord(domain, apiKey);

    return {
      added: false,
      message: `A record already points to Vercel: ${domain}`,
    };
  }
}

/**
 * Verify that only the Vercel A record exists for a domain
 * Throws error if any other A records are found
 */
async function verifyOnlyVercelARecord(domain: string, apiKey: string): Promise<void> {
  const listUrl = `${NAMESILO_API_BASE}/dnsListRecords?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}`;
  const response = await rateLimitedFetch(listUrl);

  if (!response.ok) {
    throw new Error(`DNS verification failed: HTTP ${response.status}`);
  }

  interface DnsRecord {
    type: string;
    host: string;
    value: string;
  }
  interface DnsListResponse {
    reply: {
      code: string | number;
      detail: string;
      resource_record?: DnsRecord[];
    };
  }

  const data: DnsListResponse = await response.json();
  if (String(data.reply.code) !== "300") {
    throw new Error(`DNS verification failed: ${data.reply.code} - ${data.reply.detail}`);
  }

  const records = data.reply.resource_record || [];
  const rootARecords = records.filter(
    (r) => r.type === "A" && (r.host === "@" || r.host === domain)
  );

  const nonVercelRecords = rootARecords.filter((r) => r.value !== VERCEL_IP);
  if (nonVercelRecords.length > 0) {
    const ips = nonVercelRecords.map((r) => r.value).join(", ");
    throw new Error(
      `DNS verification failed: Found unexpected A records (${ips}). Only ${VERCEL_IP} should exist.`
    );
  }

  if (rootARecords.length === 0) {
    throw new Error(`DNS verification failed: No A records found for ${domain}`);
  }

  console.log(`DNS verified: ${domain} has only Vercel A record`);
}

/**
 * Find the first available non-premium domain under budget
 */
export async function findAvailableDomain(
  candidates: string[],
  maxPriceUsd: number
): Promise<AvailableDomain | null> {
  if (candidates.length === 0) {
    return null;
  }

  const result = await checkAvailability(candidates);

  // Find first available domain that's not premium and under budget
  for (const candidate of candidates) {
    const available = result.available.find((d) => d.domain === candidate);
    if (available && available.premium === 0 && available.price <= maxPriceUsd) {
      return available;
    }
  }

  return null;
}

// -----------------------------------------------------------------------------
// Domain ownership verification (for "Add Existing" flow)
// -----------------------------------------------------------------------------

export interface OwnedDomain {
  domain: string;
  created: string;
  expires: string;
  status: string;
  locked: boolean;
  private: boolean;
  auto_renew: boolean;
}

interface ListDomainsResponse {
  reply: {
    code: string | number;
    detail: string;
    domains?: {
      domain: string | string[];
    };
  };
}

interface DomainInfoResponse {
  reply: {
    code: string | number;
    detail: string;
    created?: string;
    expires?: string;
    status?: string;
    locked?: string; // "Yes" or "No"
    private?: string; // "Yes" or "No"
    auto_renew?: string; // "Yes" or "No"
  };
}

/**
 * List all domains owned by the NameSilo account
 * Used to verify ownership before adding existing domains
 */
export async function listOwnedDomains(): Promise<OwnedDomain[]> {
  const apiKey = getApiKey();
  const url = `${NAMESILO_API_BASE}/listDomains?version=1&type=json&key=${apiKey}`;

  const data = (await fetchWithRetry(url)) as ListDomainsResponse;
  const reply = data.reply;

  if (String(reply.code) !== "300") {
    throw new Error(`NameSilo error ${reply.code}: ${reply.detail}`);
  }

  // Parse domains list
  // JSON API returns reply.domains as array of {domain, created, expires} objects
  if (!reply.domains || !Array.isArray(reply.domains)) {
    return [];
  }

  return reply.domains.map((d: { domain: string; created?: string; expires?: string }) => ({
    domain: d.domain,
    created: d.created || "",
    expires: d.expires || "",
    status: "Active",
    locked: false,
    private: false,
    auto_renew: false,
  }));
}

/**
 * Get detailed info for a specific domain
 * Used for DNS details view
 */
export async function getDomainInfo(domain: string): Promise<OwnedDomain | null> {
  const apiKey = getApiKey();
  const url = `${NAMESILO_API_BASE}/getDomainInfo?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}`;

  const data = (await fetchWithRetry(url)) as DomainInfoResponse;
  const reply = data.reply;

  // Code 300 = success, other codes may mean domain not found
  if (String(reply.code) !== "300") {
    return null;
  }

  return {
    domain,
    created: reply.created || "",
    expires: reply.expires || "",
    status: reply.status || "Unknown",
    locked: reply.locked === "Yes",
    private: reply.private === "Yes",
    auto_renew: reply.auto_renew === "Yes",
  };
}

export interface OwnershipResult {
  owned: boolean;
  error?: string;
}

/**
 * Verify that a domain is owned by this NameSilo account
 *
 * @param domain - The domain to check
 * @returns { owned: boolean, error?: string } - Ownership status with optional error
 */
export async function verifyDomainOwnership(domain: string): Promise<OwnershipResult> {
  try {
    const owned = await listOwnedDomains();
    const isOwned = owned.some((d) => d.domain.toLowerCase() === domain.toLowerCase());
    return { owned: isOwned };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Failed to verify domain ownership:", err);
    return { owned: false, error: message };
  }
}

/**
 * Get DNS records for a domain
 * Used for DNS details view
 */
export interface DnsRecord {
  record_id: string;
  type: string;
  host: string;
  value: string;
  ttl: number;
  distance?: number; // For MX records
}

export async function getDnsRecords(domain: string): Promise<DnsRecord[]> {
  const apiKey = getApiKey();
  const url = `${NAMESILO_API_BASE}/dnsListRecords?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}`;

  interface DnsListResponse {
    reply: {
      code: string | number;
      detail: string;
      resource_record?: Array<{
        record_id: string;
        type: string;
        host: string;
        value: string;
        ttl: string | number;
        distance?: string | number;
      }>;
    };
  }

  const data = (await fetchWithRetry(url)) as DnsListResponse;
  const reply = data.reply;

  if (String(reply.code) !== "300") {
    throw new Error(`NameSilo DNS error ${reply.code}: ${reply.detail}`);
  }

  return (reply.resource_record || []).map((r) => ({
    record_id: r.record_id,
    type: r.type,
    host: r.host,
    value: r.value,
    ttl: typeof r.ttl === "number" ? r.ttl : parseInt(String(r.ttl), 10),
    distance: r.distance
      ? typeof r.distance === "number"
        ? r.distance
        : parseInt(String(r.distance), 10)
      : undefined,
  }));
}

/**
 * Get NameSilo account balance
 * Used for low funds notifications
 */
export async function getAccountBalance(): Promise<number> {
  const apiKey = getApiKey();
  const url = `${NAMESILO_API_BASE}/getAccountBalance?version=1&type=json&key=${apiKey}`;

  interface BalanceResponse {
    reply: {
      code: string | number;
      detail: string;
      balance?: string | number;
    };
  }

  const data = (await fetchWithRetry(url)) as BalanceResponse;
  const reply = data.reply;

  if (String(reply.code) !== "300") {
    throw new Error(`NameSilo error ${reply.code}: ${reply.detail}`);
  }

  const balance = reply.balance;
  if (balance === undefined) {
    throw new Error("NameSilo API did not return balance");
  }

  return typeof balance === "number" ? balance : parseFloat(String(balance));
}
