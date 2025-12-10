/**
 * NameSilo API Client
 *
 * Required env var:
 * - NAMESILO_API_KEY
 *
 * Documentation: https://www.namesilo.com/api-reference
 */

const NAMESILO_API_BASE = "https://www.namesilo.com/api";

// Rate limiting: 1 request per second
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL_MS = 1000;

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function getApiKey(): string {
  const key = process.env.NAMESILO_API_KEY;
  if (!key) {
    throw new Error("Missing NAMESILO_API_KEY");
  }
  return key;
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
export async function checkAvailability(
  domains: string[]
): Promise<AvailabilityResult> {
  const apiKey = getApiKey();

  // NameSilo accepts comma-separated domains
  const domainsParam = domains.slice(0, 200).join(",");
  const url = `${NAMESILO_API_BASE}/checkRegisterAvailability?version=1&type=json&key=${apiKey}&domains=${encodeURIComponent(domainsParam)}`;

  const response = await rateLimitedFetch(url);

  if (!response.ok) {
    throw new Error(`NameSilo API error: ${response.status}`);
  }

  const data: NameSiloResponse = await response.json();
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
export async function registerDomain(
  domain: string
): Promise<RegistrationResult> {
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

/**
 * Add a DNS record to a domain
 * Used for Vercel TXT verification
 */
export async function addDnsRecord(
  domain: string,
  recordType: string,
  host: string,
  value: string,
  ttl: number = 3600
): Promise<void> {
  const apiKey = getApiKey();

  // Extract the root domain (e.g., "example.com" from "_vercel.example.com")
  const parts = domain.split(".");
  const rootDomain = parts.slice(-2).join(".");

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
    throw new Error(
      `NameSilo DNS error ${data.reply.code}: ${data.reply.detail}`
    );
  }
}

/**
 * Change nameservers for a domain
 * Used to point domain to Vercel after verification
 */
export async function changeNameServers(
  domain: string,
  nameservers: string[]
): Promise<void> {
  const apiKey = getApiKey();

  // Build nameserver params (ns1, ns2, ns3, ...)
  const nsParams = nameservers
    .slice(0, 13) // Max 13 nameservers
    .map((ns, i) => `ns${i + 1}=${encodeURIComponent(ns)}`)
    .join("&");

  const url = `${NAMESILO_API_BASE}/changeNameServers?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}&${nsParams}`;

  const response = await rateLimitedFetch(url);

  if (!response.ok) {
    throw new Error(`NameSilo nameserver API error: ${response.status}`);
  }

  const data: NameSiloResponse = await response.json();

  if (String(data.reply.code) !== "300") {
    throw new Error(
      `NameSilo nameserver error ${data.reply.code}: ${data.reply.detail}`
    );
  }
}

/**
 * Update the A record for a domain to point to Vercel's IP
 * This is the preferred method (instead of changing nameservers)
 */
export async function setVercelARecord(domain: string): Promise<void> {
  const VERCEL_IP = "76.76.21.21";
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
    throw new Error(
      `NameSilo DNS list error ${listData.reply.code}: ${listData.reply.detail}`
    );
  }

  // Find and delete any existing root A records (not pointing to Vercel)
  const records = listData.reply.resource_record || [];
  for (const record of records) {
    if (
      record.type === "A" &&
      record.host === domain &&
      record.value !== VERCEL_IP
    ) {
      console.log(`Deleting old A record: ${record.value}`);
      const deleteUrl = `${NAMESILO_API_BASE}/dnsDeleteRecord?version=1&type=json&key=${apiKey}&domain=${encodeURIComponent(domain)}&rrid=${record.record_id}`;
      await rateLimitedFetch(deleteUrl);
    }
  }

  // Check if Vercel A record already exists
  const hasVercelRecord = records.some(
    (r) => r.type === "A" && r.host === domain && r.value === VERCEL_IP
  );

  if (!hasVercelRecord) {
    // Add new A record pointing to Vercel
    const addUrl =
      `${NAMESILO_API_BASE}/dnsAddRecord?version=1&type=json&key=${apiKey}` +
      `&domain=${encodeURIComponent(domain)}` +
      `&rrtype=A` +
      `&rrhost=` +
      `&rrvalue=${VERCEL_IP}` +
      `&rrttl=3600`;

    const addResponse = await rateLimitedFetch(addUrl);

    if (!addResponse.ok) {
      throw new Error(`NameSilo DNS add error: ${addResponse.status}`);
    }

    const addData: NameSiloResponse = await addResponse.json();

    if (String(addData.reply.code) !== "300") {
      throw new Error(
        `NameSilo DNS add error ${addData.reply.code}: ${addData.reply.detail}`
      );
    }

    console.log(`Added A record: ${domain} -> ${VERCEL_IP}`);
  } else {
    console.log(`A record already points to Vercel: ${domain}`);
  }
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
