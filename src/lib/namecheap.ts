/**
 * Namecheap API Client
 *
 * Required env vars:
 * - NAMECHEAP_API_KEY
 * - NAMECHEAP_API_USER
 * - NAMECHEAP_CLIENT_IP (required when using proxy)
 * - FIXIE_URL or STATIC_IP_PROXY_URL (static IP proxy for IP whitelisting)
 *
 * Documentation: https://www.namecheap.com/support/api/methods/
 */

import fetch, { Response } from "node-fetch";
import { HttpsProxyAgent } from "hpagent";
import { XMLParser } from "fast-xml-parser";
import psl from "psl";
import { VERCEL_IP } from "./constants";

const NAMECHEAP_API_BASE = "https://api.namecheap.com/xml.response";

// Rate limiting: 1 request per second
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL_MS = 1000;

// Retry configuration for rate limit errors
// NOTE: Retry logic is only applied to READ operations (listOwnedDomains, getDnsRecords,
// verifyDomainOwnership). Write operations (addDnsRecord, setVercelARecord) intentionally
// do NOT retry because they mutate state.
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 2000;

// XML Parser configuration
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
});

// -----------------------------------------------------------------------------
// Domain Parsing
// -----------------------------------------------------------------------------

interface ParsedDomain {
  sld: string;
  tld: string;
}

/**
 * Parse a domain into SLD and TLD using the Public Suffix List.
 * Handles multi-part TLDs like .co.uk, .com.au correctly.
 *
 * @param domain - Full domain like "example.co.uk"
 * @returns { sld: "example", tld: "co.uk" }
 */
export function parseDomainParts(domain: string): ParsedDomain {
  const parsed = psl.parse(domain);

  // psl.parse returns { error: { code, message } } for parse errors
  // or { error: undefined, sld, tld, ... } for successful parses
  if (parsed.error !== undefined) {
    // Fallback to naive parsing for invalid domains
    const parts = domain.split(".");
    const tld = parts.pop()!;
    const sld = parts.join(".");
    return { sld, tld };
  }

  // At this point parsed is ParsedDomain, but sld/tld can be null
  if (!parsed.sld || !parsed.tld) {
    // Fallback for domains that psl can't fully parse
    const parts = domain.split(".");
    const tld = parts.pop()!;
    const sld = parts.join(".");
    return { sld, tld };
  }

  return { sld: parsed.sld, tld: parsed.tld };
}

// -----------------------------------------------------------------------------
// Configuration
// -----------------------------------------------------------------------------

interface NamecheapConfig {
  apiKey: string;
  apiUser: string;
  clientIp: string;
  proxyUrl: string | null;
}

function getConfig(): NamecheapConfig {
  const apiKey = process.env.NAMECHEAP_API_KEY;
  const apiUser = process.env.NAMECHEAP_API_USER;
  // Support multiple proxy env var names for flexibility
  const proxyUrl = process.env.FIXIE_URL || process.env.STATIC_IP_PROXY_URL || null;
  const clientIp = process.env.NAMECHEAP_CLIENT_IP || "";

  if (!apiKey) throw new Error("Missing NAMECHEAP_API_KEY");
  if (!apiUser) throw new Error("Missing NAMECHEAP_API_USER");
  if (proxyUrl && !clientIp) {
    throw new Error("NAMECHEAP_CLIENT_IP required when using proxy");
  }

  return { apiKey, apiUser, clientIp, proxyUrl };
}

function getProxyAgent(): HttpsProxyAgent | undefined {
  const { proxyUrl } = getConfig();
  if (!proxyUrl) return undefined;

  return new HttpsProxyAgent({
    keepAlive: true,
    proxy: proxyUrl,
  });
}

// -----------------------------------------------------------------------------
// Rate Limiting and Retry
// -----------------------------------------------------------------------------

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rateLimitedFetch(url: string, agent?: HttpsProxyAgent): Promise<Response> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;

  if (timeSinceLastRequest < MIN_REQUEST_INTERVAL_MS) {
    await delay(MIN_REQUEST_INTERVAL_MS - timeSinceLastRequest);
  }

  lastRequestTime = Date.now();
  return fetch(url, { method: "GET", agent });
}

// -----------------------------------------------------------------------------
// XML Response Types
// -----------------------------------------------------------------------------

interface NamecheapApiResponse {
  ApiResponse: {
    "@_Status": string;
    Errors?: {
      Error?: { "#text": string } | Array<{ "#text": string }>;
    };
    CommandResponse?: Record<string, unknown>;
  };
}

interface DomainListCommandResponse {
  DomainGetListResult?: {
    Domain?: NamecheapDomainXml | NamecheapDomainXml[];
  };
}

interface NamecheapDomainXml {
  "@_Name": string;
  "@_Created": string;
  "@_Expires": string;
  "@_IsExpired": string;
  "@_IsLocked": string;
  "@_AutoRenew": string;
  "@_WhoisGuard": string;
}

interface DnsHostsCommandResponse {
  DomainDNSGetHostsResult?: {
    host?: NamecheapHostXml | NamecheapHostXml[];
  };
}

interface NamecheapHostXml {
  "@_HostId": string;
  "@_Name": string;
  "@_Type": string;
  "@_Address": string;
  "@_MXPref"?: string;
  "@_TTL": string;
}

// -----------------------------------------------------------------------------
// XML Parsing Helpers
// -----------------------------------------------------------------------------

function parseApiResponse(xml: string): NamecheapApiResponse {
  return xmlParser.parse(xml) as NamecheapApiResponse;
}

function isApiSuccess(response: NamecheapApiResponse): boolean {
  return response.ApiResponse["@_Status"] === "OK";
}

function getApiError(response: NamecheapApiResponse): string {
  const errors = response.ApiResponse.Errors?.Error;
  if (!errors) return "Unknown Namecheap API error";

  if (Array.isArray(errors)) {
    return errors.map((e) => e["#text"]).join("; ");
  }
  return errors["#text"] || "Unknown Namecheap API error";
}

/**
 * Check if error is a rate limit error that should be retried
 */
function isRateLimitError(response: NamecheapApiResponse): boolean {
  const errorText = getApiError(response).toLowerCase();
  return (
    errorText.includes("too many requests") ||
    errorText.includes("rate limit") ||
    errorText.includes("api calls exceeded")
  );
}

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface NamecheapDomain {
  domain: string;
  created: string;
  expires: string;
  isExpired: boolean;
  isLocked: boolean;
  autoRenew: boolean;
  whoisGuard: string;
}

export interface NamecheapDnsRecord {
  hostId: string;
  name: string;
  type: string;
  address: string;
  ttl: number;
  mxPref?: number;
}

export interface SetARecordResult {
  added: boolean;
  message: string;
}

// -----------------------------------------------------------------------------
// API Methods
// -----------------------------------------------------------------------------

/**
 * Make a request to the Namecheap API (no retry)
 */
async function namecheapRequest(
  command: string,
  params: Record<string, string> = {}
): Promise<NamecheapApiResponse> {
  const { apiKey, apiUser, clientIp } = getConfig();
  const agent = getProxyAgent();

  const queryParams = new URLSearchParams({
    ApiUser: apiUser,
    ApiKey: apiKey,
    UserName: apiUser,
    Command: command,
    ClientIp: clientIp,
    ...params,
  });

  const url = `${NAMECHEAP_API_BASE}?${queryParams.toString()}`;

  const response = await rateLimitedFetch(url, agent);

  if (!response.ok) {
    throw new Error(`Namecheap API HTTP error: ${response.status}`);
  }

  const xml = await response.text();
  const parsed = parseApiResponse(xml);

  if (!isApiSuccess(parsed)) {
    throw new Error(`Namecheap API error: ${getApiError(parsed)}`);
  }

  return parsed;
}

/**
 * Make a request with retry logic for rate limit errors
 * Used only for READ operations
 */
async function namecheapRequestWithRetry(
  command: string,
  params: Record<string, string> = {}
): Promise<NamecheapApiResponse> {
  const { apiKey, apiUser, clientIp } = getConfig();
  const agent = getProxyAgent();

  const queryParams = new URLSearchParams({
    ApiUser: apiUser,
    ApiKey: apiKey,
    UserName: apiUser,
    Command: command,
    ClientIp: clientIp,
    ...params,
  });

  const url = `${NAMECHEAP_API_BASE}?${queryParams.toString()}`;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const response = await rateLimitedFetch(url, agent);

    if (!response.ok) {
      throw new Error(`Namecheap API HTTP error: ${response.status}`);
    }

    const xml = await response.text();
    const parsed = parseApiResponse(xml);

    if (isApiSuccess(parsed)) {
      return parsed;
    }

    // Check if it's a rate limit error and we can retry
    if (isRateLimitError(parsed) && attempt < MAX_RETRIES) {
      const retryDelay = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt);
      console.log(
        `Namecheap rate limit, retrying in ${retryDelay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`
      );
      await delay(retryDelay);
      continue;
    }

    // Non-retryable error or max retries exceeded
    throw new Error(`Namecheap API error: ${getApiError(parsed)}`);
  }

  /* v8 ignore next -- @preserve TypeScript requires return path after loop */
  throw new Error("Namecheap rate limit exceeded after max retries");
}

/**
 * List all domains owned by the Namecheap account
 */
export async function listOwnedDomains(): Promise<NamecheapDomain[]> {
  const response = await namecheapRequestWithRetry("namecheap.domains.getList");
  const commandResponse = response.ApiResponse.CommandResponse as DomainListCommandResponse;

  const domains: NamecheapDomain[] = [];
  const domainData = commandResponse?.DomainGetListResult?.Domain;

  if (!domainData) {
    return domains;
  }

  const domainList = Array.isArray(domainData) ? domainData : [domainData];

  for (const d of domainList) {
    domains.push({
      domain: d["@_Name"],
      created: d["@_Created"],
      expires: d["@_Expires"],
      isExpired: d["@_IsExpired"].toLowerCase() === "true",
      isLocked: d["@_IsLocked"].toLowerCase() === "true",
      autoRenew: d["@_AutoRenew"].toLowerCase() === "true",
      whoisGuard: d["@_WhoisGuard"],
    });
  }

  return domains;
}

/**
 * Get DNS records for a domain (hosts)
 */
export async function getDnsRecords(domain: string): Promise<NamecheapDnsRecord[]> {
  // Parse domain into SLD and TLD (handles multi-part TLDs like .co.uk)
  const { sld, tld } = parseDomainParts(domain);

  const response = await namecheapRequestWithRetry("namecheap.domains.dns.getHosts", {
    SLD: sld,
    TLD: tld,
  });

  const commandResponse = response.ApiResponse.CommandResponse as DnsHostsCommandResponse;
  const records: NamecheapDnsRecord[] = [];
  const hostData = commandResponse?.DomainDNSGetHostsResult?.host;

  if (!hostData) {
    return records;
  }

  const hostList = Array.isArray(hostData) ? hostData : [hostData];

  for (const h of hostList) {
    records.push({
      hostId: h["@_HostId"],
      name: h["@_Name"],
      type: h["@_Type"],
      address: h["@_Address"],
      mxPref: h["@_MXPref"] ? parseInt(h["@_MXPref"], 10) : undefined,
      ttl: parseInt(h["@_TTL"], 10) || 1800,
    });
  }

  return records;
}

interface DnsHostInput {
  name: string;
  type: string;
  address: string;
  ttl?: number;
  mxPref?: number;
}

/**
 * Set DNS hosts for a domain
 * Note: Namecheap requires setting ALL hosts at once (not individual add/update)
 */
async function setDnsHosts(domain: string, hosts: DnsHostInput[]): Promise<void> {
  // Parse domain into SLD and TLD (handles multi-part TLDs like .co.uk)
  const { sld, tld } = parseDomainParts(domain);

  const params: Record<string, string> = {
    SLD: sld,
    TLD: tld,
  };

  // Add each host as HostName1, RecordType1, Address1, etc.
  hosts.forEach((host, index) => {
    const i = index + 1;
    params[`HostName${i}`] = host.name;
    params[`RecordType${i}`] = host.type;
    params[`Address${i}`] = host.address;
    params[`TTL${i}`] = String(host.ttl || 1800);
    if (host.mxPref !== undefined) {
      params[`MXPref${i}`] = String(host.mxPref);
    }
  });

  // Write operation - no retry
  await namecheapRequest("namecheap.domains.dns.setHosts", params);
}

/**
 * Add a DNS record to a domain
 * Since Namecheap requires setting all hosts at once, we:
 * 1. Get existing hosts
 * 2. Add the new record
 * 3. Set all hosts
 */
export async function addDnsRecord(
  domain: string,
  recordType: string,
  host: string,
  value: string,
  ttl: number = 1800
): Promise<void> {
  // Get existing records
  const existingRecords = await getDnsRecords(domain);

  // Convert to the format needed for setHosts
  const hosts: DnsHostInput[] = existingRecords.map((r) => ({
    name: r.name,
    type: r.type,
    address: r.address,
    ttl: r.ttl,
    mxPref: r.mxPref,
  }));

  // Add new record
  hosts.push({
    name: host,
    type: recordType,
    address: value,
    ttl,
  });

  // Set all hosts
  await setDnsHosts(domain, hosts);
}

/**
 * Update the A record for a domain to point to Vercel's IP
 * Returns result indicating if record was added or already existed
 */
export async function setVercelARecord(domain: string): Promise<SetARecordResult> {
  // Get existing records
  const existingRecords = await getDnsRecords(domain);

  // Convert to the format needed for setHosts, filtering out old root A records
  const hosts: DnsHostInput[] = existingRecords
    .filter((r) => !(r.type === "A" && r.name === "@" && r.address !== VERCEL_IP))
    .map((r) => ({
      name: r.name,
      type: r.type,
      address: r.address,
      ttl: r.ttl,
      mxPref: r.mxPref,
    }));

  // Check if Vercel A record already exists
  const hasVercelRecord = hosts.some(
    (h) => h.type === "A" && h.name === "@" && h.address === VERCEL_IP
  );

  if (hasVercelRecord) {
    return {
      added: false,
      message: `A record already points to Vercel: ${domain}`,
    };
  }

  // Add Vercel A record
  hosts.push({
    name: "@",
    type: "A",
    address: VERCEL_IP,
    ttl: 1800,
  });

  // Set all hosts
  await setDnsHosts(domain, hosts);

  return {
    added: true,
    message: `Added A record: ${domain} -> ${VERCEL_IP}`,
  };
}

export interface OwnershipResult {
  owned: boolean;
  error?: string;
}

/**
 * Verify that a domain is owned by this Namecheap account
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
    console.error("Failed to verify Namecheap domain ownership:", err);
    return { owned: false, error: message };
  }
}
