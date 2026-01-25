/**
 * Namecheap API Unit Tests
 *
 * All HTTP requests are mocked via node-fetch mock.
 * These tests focus on:
 * - XML response parsing
 * - Rate limiting
 * - Retry logic for rate limit errors
 * - Error handling
 * - Domain and DNS operations
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Use vi.hoisted to ensure mock is available before vi.mock is evaluated
const { mockFetchFn } = vi.hoisted(() => ({
  mockFetchFn: vi.fn(),
}));

// Mock node-fetch
vi.mock("node-fetch", () => ({
  default: mockFetchFn,
  Response: class MockResponse {
    ok: boolean;
    status: number;
    private body: string;

    constructor(body: string, init?: { status?: number }) {
      this.body = body;
      this.status = init?.status ?? 200;
      this.ok = this.status >= 200 && this.status < 300;
    }

    text() {
      return Promise.resolve(this.body);
    }

    json() {
      return Promise.reject(new Error("XML response, use text()"));
    }
  },
}));

// ============================================================================
// Mock XML Response Builders
// ============================================================================

interface MockResponseLike {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<never>;
}

/**
 * Create a mock fetch Response object for Namecheap XML responses
 */
function createMockXmlResponse(xml: string, ok = true, status = 200): MockResponseLike {
  return {
    ok,
    status,
    json: () => Promise.reject(new Error("XML response, use text()")),
    text: () => Promise.resolve(xml),
  };
}

/**
 * Build Namecheap API success response XML
 */
function successXml(commandResponse: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="OK">
  <Errors/>
  <Warnings/>
  <RequestedCommand>namecheap.test</RequestedCommand>
  <CommandResponse>
    ${commandResponse}
  </CommandResponse>
  <Server>SERVER</Server>
  <GMTTimeDifference>--5:00</GMTTimeDifference>
  <ExecutionTime>0.01</ExecutionTime>
</ApiResponse>`;
}

/**
 * Build Namecheap API error response XML
 */
function errorXml(errorMessage: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="ERROR">
  <Errors>
    <Error Number="1">${errorMessage}</Error>
  </Errors>
  <Warnings/>
  <RequestedCommand>namecheap.test</RequestedCommand>
  <Server>SERVER</Server>
  <GMTTimeDifference>--5:00</GMTTimeDifference>
  <ExecutionTime>0.01</ExecutionTime>
</ApiResponse>`;
}

/**
 * Build rate limit error XML
 */
function rateLimitErrorXml(): string {
  return errorXml("Too many requests. Please try again later.");
}

const mockResponses = {
  /** Success response with domain list */
  domainList: (
    domains: Array<{
      name: string;
      created?: string;
      expires?: string;
      isExpired?: string;
      isLocked?: string;
      autoRenew?: string;
      whoisGuard?: string;
    }>
  ) => {
    const domainXml = domains
      .map(
        (d) => `<Domain
        ID="123"
        Name="${d.name}"
        User="testuser"
        Created="${d.created || "01/01/2024"}"
        Expires="${d.expires || "01/01/2025"}"
        IsExpired="${d.isExpired || "false"}"
        IsLocked="${d.isLocked || "true"}"
        AutoRenew="${d.autoRenew || "false"}"
        WhoisGuard="${d.whoisGuard || "ENABLED"}"
        IsPremium="false"
        IsOurDNS="true"/>`
      )
      .join("\n");
    return createMockXmlResponse(
      successXml(`<DomainGetListResult>${domainXml}</DomainGetListResult>`)
    );
  },

  /** Success response with empty domain list */
  emptyDomainList: () =>
    createMockXmlResponse(successXml(`<DomainGetListResult></DomainGetListResult>`)),

  /** Success response with DNS hosts */
  dnsHosts: (
    hosts: Array<{
      hostId?: string;
      name: string;
      type: string;
      address: string;
      ttl?: string;
      mxPref?: string;
    }>
  ) => {
    const hostXml = hosts
      .map(
        (h) =>
          `<host
        HostId="${h.hostId || "1"}"
        Name="${h.name}"
        Type="${h.type}"
        Address="${h.address}"
        ${h.mxPref ? `MXPref="${h.mxPref}"` : ""}
        TTL="${h.ttl || "1800"}"
        AssociatedAppTitle=""
        FriendlyName=""
        IsActive="true"
        IsDDNSEnabled="false"/>`
      )
      .join("\n");
    return createMockXmlResponse(
      successXml(
        `<DomainDNSGetHostsResult Domain="test.com" IsUsingOurDNS="true">${hostXml}</DomainDNSGetHostsResult>`
      )
    );
  },

  /** Success response with empty DNS hosts */
  emptyDnsHosts: () =>
    createMockXmlResponse(
      successXml(
        `<DomainDNSGetHostsResult Domain="test.com" IsUsingOurDNS="true"></DomainDNSGetHostsResult>`
      )
    ),

  /** Success response for setHosts */
  setHostsSuccess: () =>
    createMockXmlResponse(
      successXml(`<DomainDNSSetHostsResult Domain="test.com" IsSuccess="true"/>`)
    ),

  /** Generic success response */
  success: () => createMockXmlResponse(successXml("")),

  /** Error response */
  error: (message: string) => createMockXmlResponse(errorXml(message)),

  /** Rate limit error */
  rateLimit: () => createMockXmlResponse(rateLimitErrorXml()),

  /** HTTP error response */
  httpError: (status: number) => createMockXmlResponse("", false, status),
};

// ============================================================================
// Tests
// ============================================================================

// ==========================================================================
// parseDomainParts Tests (no API, no mocking needed)
// ==========================================================================

describe("parseDomainParts", () => {
  it("handles multi-part TLDs correctly (.co.uk)", async () => {
    const { parseDomainParts } = await import("./namecheap");
    // This is the bug fix - naive split would return sld="example.co", tld="uk"
    expect(parseDomainParts("example.co.uk")).toEqual({ sld: "example", tld: "co.uk" });
  });

  it("still works for simple TLDs (.online)", async () => {
    const { parseDomainParts } = await import("./namecheap");
    // Ensure we don't break existing .online domains
    expect(parseDomainParts("track.online")).toEqual({ sld: "track", tld: "online" });
  });
});

describe("namecheap", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NAMECHEAP_API_KEY", "test-api-key");
    vi.stubEnv("NAMECHEAP_API_USER", "test-user");
    vi.stubEnv("NAMECHEAP_CLIENT_IP", "1.2.3.4");
    // Don't set proxy URL by default - tests work without it

    // Reset modules to clear rate limiter state
    vi.resetModules();

    // Clear mock history
    mockFetchFn.mockReset();

    // Mock Date.now for rate limiting tests
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-12-10T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ==========================================================================
  // Configuration Tests
  // ==========================================================================

  describe("configuration", () => {
    it("throws when API key is missing", async () => {
      vi.stubEnv("NAMECHEAP_API_KEY", "");
      vi.resetModules();

      const { listOwnedDomains } = await import("./namecheap");

      await expect(listOwnedDomains()).rejects.toThrow("Missing NAMECHEAP_API_KEY");
    });

    it("throws when API user is missing", async () => {
      vi.stubEnv("NAMECHEAP_API_USER", "");
      vi.resetModules();

      const { listOwnedDomains } = await import("./namecheap");

      await expect(listOwnedDomains()).rejects.toThrow("Missing NAMECHEAP_API_USER");
    });

    it("throws when proxy is set but client IP is missing", async () => {
      vi.stubEnv("FIXIE_URL", "http://proxy.example.com");
      vi.stubEnv("NAMECHEAP_CLIENT_IP", "");
      vi.resetModules();

      const { listOwnedDomains } = await import("./namecheap");

      await expect(listOwnedDomains()).rejects.toThrow(
        "NAMECHEAP_CLIENT_IP required when using proxy"
      );
    });

    it("accepts FIXIE_URL as proxy", async () => {
      vi.stubEnv("FIXIE_URL", "http://proxy.example.com");
      vi.resetModules();

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      const { listOwnedDomains } = await import("./namecheap");
      await listOwnedDomains();

      expect(mockFetchFn).toHaveBeenCalled();
    });

    it("accepts STATIC_IP_PROXY_URL as proxy", async () => {
      vi.stubEnv("STATIC_IP_PROXY_URL", "http://proxy.example.com");
      vi.resetModules();

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      const { listOwnedDomains } = await import("./namecheap");
      await listOwnedDomains();

      expect(mockFetchFn).toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // listOwnedDomains Tests
  // ==========================================================================

  describe("listOwnedDomains", () => {
    it("parses single domain response", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.domainList([
          {
            name: "example.com",
            created: "01/15/2024",
            expires: "01/15/2025",
            isExpired: "false",
            isLocked: "true",
            autoRenew: "true",
            whoisGuard: "ENABLED",
          },
        ])
      );

      const result = await listOwnedDomains();

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        domain: "example.com",
        created: "01/15/2024",
        expires: "01/15/2025",
        isExpired: false,
        isLocked: true,
        autoRenew: true,
        whoisGuard: "ENABLED",
      });
    });

    it("parses multiple domains response", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.domainList([
          { name: "example1.com" },
          { name: "example2.com" },
          { name: "example3.com" },
        ])
      );

      const result = await listOwnedDomains();

      expect(result).toHaveLength(3);
      expect(result[0].domain).toBe("example1.com");
      expect(result[1].domain).toBe("example2.com");
      expect(result[2].domain).toBe("example3.com");
    });

    it("returns empty array when no domains", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      const result = await listOwnedDomains();

      expect(result).toEqual([]);
    });

    it("parses boolean fields correctly", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.domainList([
          {
            name: "test.com",
            isExpired: "true",
            isLocked: "false",
            autoRenew: "TRUE", // Mixed case
          },
        ])
      );

      const result = await listOwnedDomains();

      expect(result[0].isExpired).toBe(true);
      expect(result[0].isLocked).toBe(false);
      expect(result[0].autoRenew).toBe(true);
    });

    it("throws on API error", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.error("Invalid API key"));

      await expect(listOwnedDomains()).rejects.toThrow("Namecheap API error: Invalid API key");
    });

    it("throws on HTTP error", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.httpError(500));

      await expect(listOwnedDomains()).rejects.toThrow("Namecheap API HTTP error: 500");
    });

    it("constructs correct API URL", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      await listOwnedDomains();

      expect(mockFetchFn).toHaveBeenCalledTimes(1);
      const calledUrl = mockFetchFn.mock.calls[0][0] as string;
      expect(calledUrl).toContain("api.namecheap.com");
      expect(calledUrl).toContain("Command=namecheap.domains.getList");
      expect(calledUrl).toContain("ApiKey=test-api-key");
      expect(calledUrl).toContain("ApiUser=test-user");
      expect(calledUrl).toContain("ClientIp=1.2.3.4");
    });
  });

  // ==========================================================================
  // getDnsRecords Tests
  // ==========================================================================

  describe("getDnsRecords", () => {
    it("parses single DNS record", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.dnsHosts([
          {
            hostId: "42",
            name: "@",
            type: "A",
            address: "1.2.3.4",
            ttl: "3600",
          },
        ])
      );

      const result = await getDnsRecords("example.com");

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        hostId: "42",
        name: "@",
        type: "A",
        address: "1.2.3.4",
        ttl: 3600,
        mxPref: undefined,
      });
    });

    it("parses multiple DNS records", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.dnsHosts([
          { hostId: "1", name: "@", type: "A", address: "1.2.3.4" },
          { hostId: "2", name: "www", type: "CNAME", address: "example.com" },
          { hostId: "3", name: "@", type: "TXT", address: "v=spf1 include:_spf.google.com ~all" },
        ])
      );

      const result = await getDnsRecords("example.com");

      expect(result).toHaveLength(3);
      expect(result[0].name).toBe("@");
      expect(result[0].type).toBe("A");
      expect(result[1].type).toBe("CNAME");
      expect(result[2].type).toBe("TXT");
    });

    it("parses MX records with MXPref", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.dnsHosts([
          { hostId: "1", name: "@", type: "MX", address: "mail.example.com", mxPref: "10" },
          { hostId: "2", name: "@", type: "MX", address: "mail2.example.com", mxPref: "20" },
        ])
      );

      const result = await getDnsRecords("example.com");

      expect(result[0].mxPref).toBe(10);
      expect(result[1].mxPref).toBe(20);
    });

    it("returns empty array when no records", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDnsHosts());

      const result = await getDnsRecords("example.com");

      expect(result).toEqual([]);
    });

    it("splits simple domain into SLD and TLD correctly", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDnsHosts());

      await getDnsRecords("example.com");

      const calledUrl = mockFetchFn.mock.calls[0][0] as string;
      expect(calledUrl).toContain("SLD=example");
      expect(calledUrl).toContain("TLD=com");
    });

    it("splits multi-part TLD domain correctly (.co.uk)", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDnsHosts());

      await getDnsRecords("example.co.uk");

      const calledUrl = mockFetchFn.mock.calls[0][0] as string;
      expect(calledUrl).toContain("SLD=example");
      expect(calledUrl).toContain("TLD=co.uk");
    });

    it("throws on API error", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.error("Domain not found"));

      await expect(getDnsRecords("notfound.com")).rejects.toThrow(
        "Namecheap API error: Domain not found"
      );
    });

    it("throws on HTTP error", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.httpError(503));

      await expect(getDnsRecords("example.com")).rejects.toThrow("Namecheap API HTTP error: 503");
    });
  });

  // ==========================================================================
  // addDnsRecord Tests
  // ==========================================================================

  describe("addDnsRecord", () => {
    it("adds TXT record successfully", async () => {
      vi.useRealTimers();
      const { addDnsRecord } = await import("./namecheap");

      // First call: get existing records
      // Second call: set all records including new one
      mockFetchFn
        .mockResolvedValueOnce(
          mockResponses.dnsHosts([{ hostId: "1", name: "@", type: "A", address: "1.2.3.4" }])
        )
        .mockResolvedValueOnce(mockResponses.setHostsSuccess());

      await addDnsRecord("example.com", "TXT", "_vercel", "verify-token-123", 1800);

      expect(mockFetchFn).toHaveBeenCalledTimes(2);

      // Second call should include both original and new record
      const setUrl = mockFetchFn.mock.calls[1][0] as string;
      expect(setUrl).toContain("Command=namecheap.domains.dns.setHosts");
      expect(setUrl).toContain("HostName1=%40"); // @
      expect(setUrl).toContain("RecordType1=A");
      expect(setUrl).toContain("HostName2=_vercel");
      expect(setUrl).toContain("RecordType2=TXT");
      expect(setUrl).toContain("Address2=verify-token-123");
    }, 10000);

    it("handles empty existing records", async () => {
      vi.useRealTimers();
      const { addDnsRecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.setHostsSuccess());

      await addDnsRecord("example.com", "A", "@", "1.2.3.4");

      expect(mockFetchFn).toHaveBeenCalledTimes(2);
      const setUrl = mockFetchFn.mock.calls[1][0] as string;
      expect(setUrl).toContain("HostName1=%40");
      expect(setUrl).toContain("RecordType1=A");
      expect(setUrl).toContain("Address1=1.2.3.4");
    }, 10000);

    it("uses default TTL of 1800", async () => {
      vi.useRealTimers();
      const { addDnsRecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.setHostsSuccess());

      await addDnsRecord("example.com", "A", "@", "1.2.3.4");

      const setUrl = mockFetchFn.mock.calls[1][0] as string;
      expect(setUrl).toContain("TTL1=1800");
    }, 10000);

    it("throws on setHosts error", async () => {
      vi.useRealTimers();
      const { addDnsRecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.error("Failed to set DNS records"));

      await expect(addDnsRecord("example.com", "A", "@", "1.2.3.4")).rejects.toThrow(
        "Namecheap API error: Failed to set DNS records"
      );
    }, 10000);
  });

  // ==========================================================================
  // setVercelARecord Tests
  // ==========================================================================

  describe("setVercelARecord", () => {
    it("adds A record when none exists", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.setHostsSuccess());

      const result = await setVercelARecord("example.com");

      expect(result.added).toBe(true);
      expect(result.message).toContain("Added A record");
      expect(mockFetchFn).toHaveBeenCalledTimes(2);

      const setUrl = mockFetchFn.mock.calls[1][0] as string;
      expect(setUrl).toContain("HostName1=%40");
      expect(setUrl).toContain("RecordType1=A");
      expect(setUrl).toContain("Address1=76.76.21.21"); // VERCEL_IP
    }, 10000);

    it("does not add when Vercel A record already exists", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn.mockResolvedValueOnce(
        mockResponses.dnsHosts([
          { hostId: "1", name: "@", type: "A", address: "76.76.21.21" }, // Already Vercel
        ])
      );

      const result = await setVercelARecord("example.com");

      expect(result.added).toBe(false);
      expect(result.message).toContain("already points to Vercel");
      // Should only call getDnsRecords, not setHosts
      expect(mockFetchFn).toHaveBeenCalledTimes(1);
    }, 10000);

    it("replaces old A record with Vercel IP", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(
          mockResponses.dnsHosts([
            { hostId: "1", name: "@", type: "A", address: "1.2.3.4" }, // Old IP
            { hostId: "2", name: "www", type: "CNAME", address: "example.com" }, // Keep this
          ])
        )
        .mockResolvedValueOnce(mockResponses.setHostsSuccess());

      const result = await setVercelARecord("example.com");

      expect(result.added).toBe(true);
      expect(mockFetchFn).toHaveBeenCalledTimes(2);

      const setUrl = mockFetchFn.mock.calls[1][0] as string;
      // Should keep CNAME record
      expect(setUrl).toContain("HostName1=www");
      expect(setUrl).toContain("RecordType1=CNAME");
      // Should add Vercel A record (old one filtered out)
      expect(setUrl).toContain("HostName2=%40");
      expect(setUrl).toContain("Address2=76.76.21.21");
    }, 10000);

    it("preserves non-root A records", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(
          mockResponses.dnsHosts([
            { hostId: "1", name: "subdomain", type: "A", address: "5.6.7.8" }, // Keep this
          ])
        )
        .mockResolvedValueOnce(mockResponses.setHostsSuccess());

      const result = await setVercelARecord("example.com");

      expect(result.added).toBe(true);
      const setUrl = mockFetchFn.mock.calls[1][0] as string;
      // Should keep subdomain A record
      expect(setUrl).toContain("HostName1=subdomain");
      expect(setUrl).toContain("Address1=5.6.7.8");
      // Should add root Vercel A record
      expect(setUrl).toContain("HostName2=%40");
      expect(setUrl).toContain("Address2=76.76.21.21");
    }, 10000);

    it("throws on getDnsRecords error", async () => {
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.error("Domain not found"));

      await expect(setVercelARecord("notfound.com")).rejects.toThrow(
        "Namecheap API error: Domain not found"
      );
    });

    it("throws on setHosts error", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.error("DNS update failed"));

      await expect(setVercelARecord("example.com")).rejects.toThrow(
        "Namecheap API error: DNS update failed"
      );
    }, 10000);
  });

  // ==========================================================================
  // verifyDomainOwnership Tests
  // ==========================================================================

  describe("verifyDomainOwnership", () => {
    it("returns { owned: true } when domain is owned", async () => {
      const { verifyDomainOwnership } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.domainList([{ name: "example.com" }, { name: "other.com" }])
      );

      const result = await verifyDomainOwnership("example.com");

      expect(result.owned).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: true } with case-insensitive matching", async () => {
      const { verifyDomainOwnership } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.domainList([{ name: "EXAMPLE.COM" }]));

      const result = await verifyDomainOwnership("example.com");

      expect(result.owned).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: false } when domain is not owned", async () => {
      const { verifyDomainOwnership } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.domainList([{ name: "other.com" }]));

      const result = await verifyDomainOwnership("example.com");

      expect(result.owned).toBe(false);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: false } when no domains owned", async () => {
      const { verifyDomainOwnership } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      const result = await verifyDomainOwnership("example.com");

      expect(result.owned).toBe(false);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: false, error } on API error", async () => {
      const { verifyDomainOwnership } = await import("./namecheap");

      mockFetchFn.mockRejectedValue(new Error("Network error"));

      const result = await verifyDomainOwnership("example.com");

      expect(result.owned).toBe(false);
      expect(result.error).toBe("Network error");
    });
  });

  // ==========================================================================
  // Rate Limiting Tests
  // ==========================================================================

  describe("rate limiting", () => {
    it("waits between requests (1 req/sec)", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      // First request
      const promise1 = listOwnedDomains();

      // Advance time slightly (not enough)
      vi.advanceTimersByTime(500);

      // Second request should wait
      const promise2 = listOwnedDomains();

      // Advance to complete requests
      await vi.runAllTimersAsync();

      await Promise.all([promise1, promise2]);

      // Both should complete
      expect(mockFetchFn).toHaveBeenCalledTimes(2);
    });

    it("does not wait if enough time has passed", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.emptyDomainList());

      // First request
      await listOwnedDomains();
      await vi.runAllTimersAsync();

      // Wait more than 1 second
      vi.advanceTimersByTime(1500);

      // Second request should not need additional delay
      await listOwnedDomains();
      await vi.runAllTimersAsync();

      // Should have made two calls
      expect(mockFetchFn).toHaveBeenCalledTimes(2);
    });
  });

  // ==========================================================================
  // Retry Logic Tests
  // ==========================================================================

  describe("retry logic", () => {
    it("retries on rate limit error and succeeds on second attempt", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.rateLimit())
        .mockResolvedValueOnce(mockResponses.domainList([{ name: "example.com" }]));

      const [result] = await Promise.all([listOwnedDomains(), vi.runAllTimersAsync()]);

      expect(mockFetchFn).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(1);
      expect(result[0].domain).toBe("example.com");
    });

    it("throws after 4 attempts (1 initial + 3 retries) on persistent rate limit", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.rateLimit());

      await expect(Promise.all([listOwnedDomains(), vi.runAllTimersAsync()])).rejects.toThrow(
        "Namecheap API error: Too many requests"
      );

      expect(mockFetchFn).toHaveBeenCalledTimes(4);
    });

    it("does not retry on non-rate-limit errors", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(mockResponses.error("Invalid API key"));

      await expect(listOwnedDomains()).rejects.toThrow("Namecheap API error: Invalid API key");
      expect(mockFetchFn).toHaveBeenCalledTimes(1);
    });

    it("uses exponential backoff delays (2s, 4s, 8s)", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      const callTimes: number[] = [];
      const startTime = Date.now();

      mockFetchFn.mockImplementation(() => {
        callTimes.push(Date.now() - startTime);
        return Promise.resolve(mockResponses.rateLimit());
      });

      await expect(Promise.all([listOwnedDomains(), vi.runAllTimersAsync()])).rejects.toThrow(
        "Namecheap API error: Too many requests"
      );

      expect(mockFetchFn).toHaveBeenCalledTimes(4);
      expect(callTimes[0]).toBe(0); // First call immediate
      expect(callTimes[1]).toBe(2000); // Second after 2s
      expect(callTimes[2]).toBe(6000); // Third after 2s + 4s
      expect(callTimes[3]).toBe(14000); // Fourth after 2s + 4s + 8s
    });

    it("succeeds on third retry after two rate limit errors", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.rateLimit())
        .mockResolvedValueOnce(mockResponses.rateLimit())
        .mockResolvedValueOnce(mockResponses.domainList([{ name: "example.com" }]));

      const [result] = await Promise.all([listOwnedDomains(), vi.runAllTimersAsync()]);

      expect(mockFetchFn).toHaveBeenCalledTimes(3);
      expect(result[0].domain).toBe("example.com");
    });

    it("retries on 'API calls exceeded' error variant", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.error("API calls exceeded for the day"))
        .mockResolvedValueOnce(mockResponses.domainList([{ name: "example.com" }]));

      const [result] = await Promise.all([listOwnedDomains(), vi.runAllTimersAsync()]);

      expect(mockFetchFn).toHaveBeenCalledTimes(2);
      expect(result[0].domain).toBe("example.com");
    });
  });

  // ==========================================================================
  // Error Handling Edge Cases
  // ==========================================================================

  describe("error handling edge cases", () => {
    it("throws on network failure", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockRejectedValue(new Error("Network connection failed"));

      await expect(listOwnedDomains()).rejects.toThrow("Network connection failed");
    });

    it("handles multiple errors in response", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      const multiErrorXml = `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="ERROR">
  <Errors>
    <Error Number="1">First error</Error>
    <Error Number="2">Second error</Error>
  </Errors>
</ApiResponse>`;

      mockFetchFn.mockResolvedValue(createMockXmlResponse(multiErrorXml));

      await expect(listOwnedDomains()).rejects.toThrow("First error; Second error");
    });

    it("handles missing CommandResponse gracefully", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      const noCommandResponseXml = `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="OK">
  <Errors/>
</ApiResponse>`;

      mockFetchFn.mockResolvedValue(createMockXmlResponse(noCommandResponseXml));

      const result = await listOwnedDomains();

      expect(result).toEqual([]);
    });

    it("handles malformed XML gracefully", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(createMockXmlResponse("not valid xml <>>"));

      // fast-xml-parser may throw or return partial results
      // We just want to ensure it doesn't crash unexpectedly
      await expect(listOwnedDomains()).rejects.toThrow();
    });
  });

  // ==========================================================================
  // XML Parsing Edge Cases
  // ==========================================================================

  describe("XML parsing edge cases", () => {
    it("handles attributes in different order", async () => {
      const { listOwnedDomains } = await import("./namecheap");

      // Attributes in different order than typical
      const reorderedXml = successXml(`
        <DomainGetListResult>
          <Domain
            WhoisGuard="ENABLED"
            AutoRenew="true"
            IsLocked="false"
            IsExpired="false"
            Expires="12/31/2025"
            Created="01/01/2024"
            Name="reordered.com"
            ID="999"/>
        </DomainGetListResult>
      `);

      mockFetchFn.mockResolvedValue(createMockXmlResponse(reorderedXml));

      const result = await listOwnedDomains();

      expect(result).toHaveLength(1);
      expect(result[0].domain).toBe("reordered.com");
      expect(result[0].created).toBe("01/01/2024");
      expect(result[0].expires).toBe("12/31/2025");
    });

    it("handles special characters in addresses", async () => {
      const { getDnsRecords } = await import("./namecheap");

      mockFetchFn.mockResolvedValue(
        mockResponses.dnsHosts([
          {
            hostId: "1",
            name: "@",
            type: "TXT",
            address: "v=spf1 include:_spf.google.com ~all",
          },
        ])
      );

      const result = await getDnsRecords("example.com");

      expect(result[0].address).toBe("v=spf1 include:_spf.google.com ~all");
    });

    it("handles empty string TTL gracefully", async () => {
      const { getDnsRecords } = await import("./namecheap");

      const emptyTtlXml = successXml(`
        <DomainDNSGetHostsResult Domain="test.com" IsUsingOurDNS="true">
          <host HostId="1" Name="@" Type="A" Address="1.2.3.4" TTL=""/>
        </DomainDNSGetHostsResult>
      `);

      mockFetchFn.mockResolvedValue(createMockXmlResponse(emptyTtlXml));

      const result = await getDnsRecords("example.com");

      // parseInt("") returns NaN, so we default to 1800
      expect(result[0].ttl).toBe(1800);
    });
  });

  // ==========================================================================
  // Write Operation No-Retry Tests
  // ==========================================================================

  describe("write operations do not retry", () => {
    it("addDnsRecord does not retry on rate limit", async () => {
      vi.useRealTimers();
      const { addDnsRecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.rateLimit());

      await expect(addDnsRecord("example.com", "A", "@", "1.2.3.4")).rejects.toThrow(
        "Namecheap API error: Too many requests"
      );

      // Should only call twice: getDnsRecords + setHosts (no retry on setHosts)
      expect(mockFetchFn).toHaveBeenCalledTimes(2);
    }, 10000);

    it("setVercelARecord does not retry on setHosts rate limit", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namecheap");

      mockFetchFn
        .mockResolvedValueOnce(mockResponses.emptyDnsHosts())
        .mockResolvedValueOnce(mockResponses.rateLimit());

      await expect(setVercelARecord("example.com")).rejects.toThrow(
        "Namecheap API error: Too many requests"
      );

      // Should only call twice: getDnsRecords + setHosts (no retry on setHosts)
      expect(mockFetchFn).toHaveBeenCalledTimes(2);
    }, 10000);
  });
});
