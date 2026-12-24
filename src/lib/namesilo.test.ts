/**
 * NameSilo API Unit Tests
 *
 * All HTTP requests are mocked via global.fetch.
 * These tests focus on:
 * - Response parsing (single vs multiple domains)
 * - Premium domain filtering
 * - Price filtering
 * - Error handling
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { createMockResponse } from "@/test/helpers";

// Store original fetch
const originalFetch = global.fetch;

// ============================================================================
// Mock Response Builders - DRY helpers for common NameSilo API responses
// ============================================================================

const mockResponses = {
  /** Success response with available domain(s) */
  available: (domains: Array<{ domain: string; price?: number; premium?: number }>) => {
    const available =
      domains.length === 1
        ? {
            domain: {
              domain: domains[0].domain,
              price: domains[0].price ?? 2.99,
              renew: 8.99,
              premium: domains[0].premium ?? 0,
              duration: 1,
            },
          }
        : domains.map((d) => ({
            domain: d.domain,
            price: d.price ?? 2.99,
            renew: 8.99,
            premium: d.premium ?? 0,
            duration: 1,
          }));
    return createMockResponse({ reply: { code: 300, detail: "success", available } });
  },

  /** Success response with unavailable domain(s) */
  unavailable: (domains: string | string[]) => {
    const unavailable = Array.isArray(domains) ? domains : { domain: domains };
    return createMockResponse({ reply: { code: 300, detail: "success", unavailable } });
  },

  /** Success response with DNS records */
  dnsRecords: (
    records: Array<{ record_id: string; type: string; host: string; value: string; ttl?: number }>
  ) => createMockResponse({ reply: { code: 300, detail: "success", resource_record: records } }),

  /** Generic success response */
  success: (extra: Record<string, unknown> = {}) =>
    createMockResponse({ reply: { code: "300", detail: "success", ...extra } }),

  /** Error response with NameSilo error code */
  error: (code: string, detail: string) => createMockResponse({ reply: { code, detail } }),

  /** HTTP error response */
  httpError: (status: number) => createMockResponse({}, false, status),
};

// ==========================================================================
// getRootDomain Tests (no API, no mocking needed)
// ==========================================================================

describe("getRootDomain", () => {
  it("handles multi-part TLDs correctly (.co.uk)", async () => {
    const { getRootDomain } = await import("./namesilo");
    // This is the bug fix - naive slice(-2) would return "co.uk" instead of "example.co.uk"
    expect(getRootDomain("example.co.uk")).toBe("example.co.uk");
    expect(getRootDomain("_vercel.example.co.uk")).toBe("example.co.uk");
  });
});

describe("namesilo", () => {
  let mockFetch: Mock;

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NAMESILO_API_KEY", "test-api-key");

    // Reset modules to clear rate limiter state
    vi.resetModules();

    // Mock fetch
    mockFetch = vi.fn();
    global.fetch = mockFetch;

    // Mock Date.now for rate limiting tests
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-12-10T12:00:00Z"));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.useRealTimers();
  });

  describe("checkAvailability", () => {
    it("parses single available domain response", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            available: {
              domain: {
                domain: "test.online",
                price: 2.99,
                renew: 8.99,
                premium: 0,
                duration: 1,
              },
            },
          },
        })
      );

      const result = await checkAvailability(["test.online"]);

      expect(result.code).toBe(300);
      expect(result.available).toHaveLength(1);
      expect(result.available[0]).toEqual({
        domain: "test.online",
        price: 2.99,
        renew: 8.99,
        premium: 0,
        duration: 1,
      });
      expect(result.unavailable).toHaveLength(0);
    });

    it("parses multiple available domains response", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test1.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
              { domain: "test2.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
            ],
          },
        })
      );

      const result = await checkAvailability(["test1.online", "test2.online"]);

      expect(result.available).toHaveLength(2);
      expect(result.available[0].domain).toBe("test1.online");
      expect(result.available[1].domain).toBe("test2.online");
    });

    it("parses single unavailable domain response", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            unavailable: {
              domain: "google.com",
            },
          },
        })
      );

      const result = await checkAvailability(["google.com"]);

      expect(result.available).toHaveLength(0);
      expect(result.unavailable).toEqual(["google.com"]);
    });

    it("parses multiple unavailable domains response", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            unavailable: ["google.com", "facebook.com"],
          },
        })
      );

      const result = await checkAvailability(["google.com", "facebook.com"]);

      expect(result.unavailable).toEqual(["google.com", "facebook.com"]);
    });

    it("parses mixed available and unavailable response", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "newdomain.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
            ],
            unavailable: ["google.com"],
          },
        })
      );

      const result = await checkAvailability(["newdomain.online", "google.com"]);

      expect(result.available).toHaveLength(1);
      expect(result.available[0].domain).toBe("newdomain.online");
      expect(result.unavailable).toEqual(["google.com"]);
    });

    it("handles string price/renew/premium/duration values", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            available: {
              domain: {
                domain: "test.online",
                price: "2.99", // String instead of number
                renew: "8.99",
                premium: "0",
                duration: "1",
              },
            },
          },
        })
      );

      const result = await checkAvailability(["test.online"]);

      expect(result.available[0].price).toBe(2.99);
      expect(result.available[0].renew).toBe(8.99);
      expect(result.available[0].premium).toBe(0);
      expect(result.available[0].duration).toBe(1);
    });

    it.each([
      {
        desc: "API error code",
        response: { reply: { code: "110", detail: "Invalid API key" } },
        error: "NameSilo error 110: Invalid API key",
      },
      {
        desc: "HTTP error",
        response: { ok: false, status: 500 },
        error: "NameSilo API error: 500",
      },
    ])("throws on $desc", async ({ response, error }) => {
      const { checkAvailability } = await import("./namesilo");

      if ("ok" in response) {
        mockFetch.mockResolvedValue(createMockResponse({}, false, response.status));
      } else {
        mockFetch.mockResolvedValue(createMockResponse(response));
      }

      await expect(checkAvailability(["test.online"])).rejects.toThrow(error);
    });

    it("throws when API key is missing", async () => {
      vi.stubEnv("NAMESILO_API_KEY", "");
      vi.resetModules();

      const { checkAvailability } = await import("./namesilo");

      await expect(checkAvailability(["test.online"])).rejects.toThrow("Missing NAMESILO_API_KEY");
    });

    it("limits domains to 200 per request", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: 300, detail: "success" },
        })
      );

      // Generate 250 domains
      const domains = Array.from({ length: 250 }, (_, i) => `domain${i}.online`);
      await checkAvailability(domains);

      // Check that the URL only contains 200 domains
      const calledUrl = mockFetch.mock.calls[0][0] as string;
      const domainsParam = new URL(calledUrl).searchParams.get("domains") || "";
      const sentDomains = decodeURIComponent(domainsParam).split(",");

      expect(sentDomains).toHaveLength(200);
    });
  });

  describe("fetchWithRetry (rate limit handling)", () => {
    it("retries on error 210 and succeeds on second attempt", async () => {
      const { checkAvailability } = await import("./namesilo");

      // First call: rate limit error 210
      // Second call: success
      mockFetch
        .mockResolvedValueOnce(mockResponses.error("210", "Misuse of API"))
        .mockResolvedValueOnce(mockResponses.available([{ domain: "test.online" }]));

      // Run promise and timers together
      const [result] = await Promise.all([
        checkAvailability(["test.online"]),
        vi.runAllTimersAsync(),
      ]);

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.available).toHaveLength(1);
      expect(result.available[0].domain).toBe("test.online");
    });

    it("throws after 4 attempts (1 initial + 3 retries) on persistent 210", async () => {
      const { checkAvailability } = await import("./namesilo");

      // All 4 attempts return 210
      mockFetch.mockResolvedValue(mockResponses.error("210", "Misuse of API"));

      // Run promise and timers together, expect rejection
      await expect(
        Promise.all([checkAvailability(["test.online"]), vi.runAllTimersAsync()])
      ).rejects.toThrow("NameSilo error 210: Misuse of API");

      expect(mockFetch).toHaveBeenCalledTimes(4);
    });

    it("does not retry on non-210 errors", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.error("110", "Invalid API key"));

      await expect(checkAvailability(["test.online"])).rejects.toThrow(
        "NameSilo error 110: Invalid API key"
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("uses exponential backoff delays (2s, 4s, 8s)", async () => {
      const { checkAvailability } = await import("./namesilo");

      // Track when each call happens
      const callTimes: number[] = [];
      const startTime = Date.now();

      mockFetch.mockImplementation(() => {
        callTimes.push(Date.now() - startTime);
        return Promise.resolve(mockResponses.error("210", "Misuse of API"));
      });

      // Run promise and timers together, expect rejection
      await expect(
        Promise.all([checkAvailability(["test.online"]), vi.runAllTimersAsync()])
      ).rejects.toThrow("NameSilo error 210");

      // Verify 4 attempts with correct delays: 0, 2000, 6000 (2+4), 14000 (2+4+8)
      expect(mockFetch).toHaveBeenCalledTimes(4);
      expect(callTimes[0]).toBe(0); // First call immediate
      expect(callTimes[1]).toBe(2000); // Second after 2s
      expect(callTimes[2]).toBe(6000); // Third after 2s + 4s
      expect(callTimes[3]).toBe(14000); // Fourth after 2s + 4s + 8s
    });

    it("succeeds on third retry after two 210 errors", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch
        .mockResolvedValueOnce(mockResponses.error("210", "Misuse of API"))
        .mockResolvedValueOnce(mockResponses.error("210", "Misuse of API"))
        .mockResolvedValueOnce(mockResponses.available([{ domain: "test.online" }]));

      // Run promise and timers together
      const [result] = await Promise.all([
        checkAvailability(["test.online"]),
        vi.runAllTimersAsync(),
      ]);

      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(result.available[0].domain).toBe("test.online");
    });
  });

  describe("findAvailableDomain", () => {
    it("returns first available non-premium domain under budget", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        mockResponses.available([{ domain: "test.online" }, { domain: "test9.online" }])
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result).toMatchObject({ domain: "test.online", price: 2.99 });
    });

    it("returns null when all domains are unavailable", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.unavailable(["test.online", "test9.online"]));

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result).toBeNull();
    });

    it.each([
      {
        desc: "filters out premium domains",
        domains: [{ domain: "test.online", price: 299, premium: 1 }, { domain: "test9.online" }],
        expected: "test9.online",
      },
      {
        desc: "filters out domains over budget",
        domains: [{ domain: "test.online", price: 10.99 }, { domain: "test9.online" }],
        expected: "test9.online",
      },
      {
        desc: "returns null when all over budget",
        domains: [
          { domain: "test.online", price: 10.99 },
          { domain: "test9.online", price: 8.99 },
        ],
        expected: null,
      },
      {
        desc: "returns null when all premium",
        domains: [
          { domain: "test.online", premium: 1 },
          { domain: "test9.online", premium: 1 },
        ],
        expected: null,
      },
    ])("$desc", async ({ domains, expected }) => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.available(domains));

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      if (expected === null) {
        expect(result).toBeNull();
      } else {
        expect(result?.domain).toBe(expected);
      }
    });

    it("returns null for empty candidates array", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      const result = await findAvailableDomain([], 5);

      expect(result).toBeNull();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("respects candidate order - returns first match", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      // API returns them in different order
      mockFetch.mockResolvedValue(
        mockResponses.available([{ domain: "test9.online" }, { domain: "test.online" }])
      );

      // Candidates in our preferred order
      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      // Should return test.online because it's first in candidates list
      expect(result?.domain).toBe("test.online");
    });

    it("accepts domain at exact price limit", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.available([{ domain: "test.online", price: 5.0 }]));

      const result = await findAvailableDomain(["test.online"], 5);

      expect(result).toMatchObject({ domain: "test.online", price: 5.0 });
    });
  });

  describe("registerDomain", () => {
    it("returns success response on successful registration", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.success({ order_amount: "2.99" }));

      const result = await registerDomain("test.online");

      expect(result).toMatchObject({
        code: "300",
        detail: "success",
        domain: "test.online",
        order_amount: "2.99",
      });
    });

    it("returns error response for failed registration", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.error("261", "Domain is not available"));

      const result = await registerDomain("taken.online");

      expect(result).toMatchObject({ code: "261", detail: "Domain is not available" });
    });

    it("throws on HTTP error", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.httpError(500));

      await expect(registerDomain("test.online")).rejects.toThrow("NameSilo API error: 500");
    });

    it("constructs correct API URL", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.success({ order_amount: "2.99" }));

      await registerDomain("test.online");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      const url = new URL(calledUrl);

      expect(url.pathname).toBe("/api/registerDomain");
      expect(url.searchParams.get("domain")).toBe("test.online");
      expect(url.searchParams.get("years")).toBe("1");
      expect(url.searchParams.get("private")).toBe("0");
      expect(url.searchParams.get("auto_renew")).toBe("0");
      expect(url.searchParams.get("key")).toBe("test-api-key");
    });
  });

  describe("addDnsRecord", () => {
    it("adds TXT record successfully", async () => {
      const { addDnsRecord } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.success());

      // Should not throw
      await addDnsRecord("test.online", "TXT", "_vercel", "verify-token-123");

      // Verify SPECIFIC URL parameters
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).toContain("dnsAddRecord");
      expect(calledUrl).toContain("domain=test.online");
      expect(calledUrl).toContain("rrtype=TXT");
      expect(calledUrl).toContain("rrhost=_vercel");
      expect(calledUrl).toContain("rrvalue=verify-token-123");
    });

    it("sends the one-hour TTL, the lowest NameSilo accepts", async () => {
      const { addDnsRecord } = await import("./namesilo");
      mockFetch.mockResolvedValue(mockResponses.success());

      await addDnsRecord("test.online", "TXT", "_vercel", "verify-token-123");

      const calledUrl = new URL(mockFetch.mock.calls[0][0] as string);
      expect(calledUrl.searchParams.get("rrttl")).toBe("3600");
    });

    it.each([
      {
        desc: "API error",
        mock: () => mockResponses.error("280", "DNS record already exists"),
        error: "NameSilo DNS error 280: DNS record already exists",
      },
      {
        desc: "HTTP error",
        mock: () => mockResponses.httpError(503),
        error: "NameSilo DNS API error: 503",
      },
    ])("throws on $desc", async ({ mock, error }) => {
      const { addDnsRecord } = await import("./namesilo");

      mockFetch.mockResolvedValue(mock());

      await expect(addDnsRecord("test.online", "TXT", "_vercel", "verify-token")).rejects.toThrow(
        error
      );
    });

    it("extracts root domain from full domain", async () => {
      const { addDnsRecord } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.success());

      await addDnsRecord("_vercel.test.online", "TXT", "_vercel", "verify-token");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      // Should use "test.online" as the domain parameter
      expect(calledUrl).toContain("domain=test.online");
    });

    it("extracts root domain correctly for multi-part TLDs (.co.uk)", async () => {
      const { addDnsRecord } = await import("./namesilo");

      mockFetch.mockResolvedValue(mockResponses.success());

      await addDnsRecord("_vercel.example.co.uk", "TXT", "_vercel", "verify-token");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      // Should use "example.co.uk" as the domain parameter, NOT "co.uk"
      expect(calledUrl).toContain("domain=example.co.uk");
    });
  });

  describe("setVercelARecord", () => {
    it("adds A record when none exists", async () => {
      // Use real timers for this test (multiple sequential rate-limited calls)
      vi.useRealTimers();

      const { setVercelARecord } = await import("./namesilo");

      // 1. List records (empty)
      // 2. Add record
      // 3. Verify record
      mockFetch
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success", resource_record: [] },
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" },
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: {
              code: "300",
              detail: "success",
              resource_record: [
                {
                  record_id: "new-123",
                  type: "A",
                  host: "@",
                  value: "76.76.21.21",
                },
              ],
            },
          })
        );

      const result = await setVercelARecord("test.online");

      expect(result.added).toBe(true);
      expect(result.message).toContain("Added A record");
      expect(mockFetch).toHaveBeenCalledTimes(3);
      const addUrl = mockFetch.mock.calls[1][0] as string;
      expect(addUrl).toContain("dnsAddRecord");
      expect(addUrl).toContain("rrtype=A");
      expect(addUrl).toContain("rrvalue=76.76.21.21");
    }, 10000); // 10s timeout for rate-limited calls

    it("does not add when Vercel A record already exists", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namesilo");

      // Mock list DNS records (Vercel record already exists)
      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            resource_record: [
              {
                record_id: "123",
                type: "A",
                host: "@", // NameSilo uses @ for root domain
                value: "76.76.21.21", // Already points to Vercel
              },
            ],
          },
        })
      );
      // Mock verification call (same record list)
      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            resource_record: [
              {
                record_id: "123",
                type: "A",
                host: "@",
                value: "76.76.21.21",
              },
            ],
          },
        })
      );

      const result = await setVercelARecord("test.online");

      expect(result.added).toBe(false);
      expect(result.message).toContain("already points to Vercel");
      // Should call list + verify, not add
      expect(mockFetch).toHaveBeenCalledTimes(2);
    }, 10000);

    it("deletes old A record before adding Vercel record", async () => {
      // Use real timers for this test (multiple sequential rate-limited calls)
      vi.useRealTimers();

      const { setVercelARecord } = await import("./namesilo");

      mockFetch
        // 1. List DNS records (has old IP)
        .mockResolvedValueOnce(
          createMockResponse({
            reply: {
              code: "300",
              detail: "success",
              resource_record: [
                {
                  record_id: "old-123",
                  type: "A",
                  host: "@", // NameSilo uses @ for root domain
                  value: "1.2.3.4", // Old IP
                },
              ],
            },
          })
        )
        // 2. Delete old A record
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" },
          })
        )
        // 3. Add new Vercel A record
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" },
          })
        )
        // 4. Verify only Vercel A record exists
        .mockResolvedValueOnce(
          createMockResponse({
            reply: {
              code: "300",
              detail: "success",
              resource_record: [
                {
                  record_id: "new-456",
                  type: "A",
                  host: "@",
                  value: "76.76.21.21", // Vercel IP
                },
              ],
            },
          })
        );

      const result = await setVercelARecord("test.online");

      expect(result.added).toBe(true);
      expect(result.message).toContain("Added A record");
      expect(mockFetch).toHaveBeenCalledTimes(4);

      // Second call should be delete
      const deleteUrl = mockFetch.mock.calls[1][0] as string;
      expect(deleteUrl).toContain("dnsDeleteRecord");
      expect(deleteUrl).toContain("rrid=old-123");

      // Third call should be add
      const addUrl = mockFetch.mock.calls[2][0] as string;
      expect(addUrl).toContain("dnsAddRecord");
    }, 10000); // 10s timeout for rate-limited calls
  });

  describe("rate limiting", () => {
    it("waits between requests (1 req/sec)", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: 300, detail: "success" },
        })
      );

      // First request
      const promise1 = checkAvailability(["test1.online"]);

      // Advance time slightly (not enough)
      vi.advanceTimersByTime(500);

      // Second request should wait
      const promise2 = checkAvailability(["test2.online"]);

      // Advance to complete first request
      await vi.runAllTimersAsync();

      await Promise.all([promise1, promise2]);

      // Both should complete
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("error handling edge cases", () => {
    it("throws on network failure", async () => {
      const { checkAvailability } = await import("./namesilo");

      // Simulate network error
      mockFetch.mockRejectedValue(new Error("Network connection failed"));

      await expect(checkAvailability(["test.online"])).rejects.toThrow("Network connection failed");
    });

    it("throws on malformed JSON response", async () => {
      const { checkAvailability } = await import("./namesilo");

      // Response that throws when parsing JSON
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError("Unexpected token")),
        text: () => Promise.resolve("not valid json"),
      } as Response);

      await expect(checkAvailability(["test.online"])).rejects.toThrow();
    });

    it("handles empty reply object gracefully", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: 300, detail: "success" },
          // No available or unavailable arrays
        })
      );

      const result = await checkAvailability(["test.online"]);

      // Should return empty arrays, not throw
      expect(result.available).toEqual([]);
      expect(result.unavailable).toEqual([]);
    });

    it("handles available object without domain property", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: {}, // Object exists but has no .domain property
          },
        })
      );

      const result = await checkAvailability(["test.online"]);

      // Should return empty arrays, not throw
      expect(result.available).toEqual([]);
      expect(result.unavailable).toEqual([]);
    });

    // Issue #156 edge cases - cover remaining branches
    it("parses available.domain as array (nested array format)", async () => {
      const { checkAvailability } = await import("./namesilo");

      // Some NameSilo responses have available.domain as an array
      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: {
              domain: [
                { domain: "test1.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
                { domain: "test2.online", price: 3.99, renew: 9.99, premium: 0, duration: 1 },
              ],
            },
          },
        })
      );

      const result = await checkAvailability(["test1.online", "test2.online"]);

      expect(result.available).toHaveLength(2);
      expect(result.available[0].domain).toBe("test1.online");
      expect(result.available[1].domain).toBe("test2.online");
    });

    it("parses unavailable.domain as object (single domain nested format)", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            unavailable: {
              domain: "taken.online",
            },
          },
        })
      );

      const result = await checkAvailability(["taken.online"]);

      expect(result.unavailable).toEqual(["taken.online"]);
    });

    it("parses unavailable.domain as array (nested array format)", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            unavailable: {
              domain: ["taken1.online", "taken2.online"],
            },
          },
        })
      );

      const result = await checkAvailability(["taken1.online", "taken2.online"]);

      expect(result.unavailable).toEqual(["taken1.online", "taken2.online"]);
    });

    it("handles undefined unavailable.domain gracefully", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            unavailable: {}, // Object exists but no domain property
          },
        })
      );

      const result = await checkAvailability(["test.online"]);

      expect(result.unavailable).toEqual([]);
    });
  });

  describe("setVercelARecord error branches", () => {
    it("throws on HTTP error when adding A record", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namesilo");

      // First call: list records (empty)
      // Second call: add record fails with HTTP error
      mockFetch
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success", resource_record: [] },
          })
        )
        .mockResolvedValueOnce(createMockResponse({}, false, 500));

      await expect(setVercelARecord("test.online")).rejects.toThrow("NameSilo DNS add error: 500");
    }, 10000);

    it("throws on API error when adding A record", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namesilo");

      mockFetch
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success", resource_record: [] },
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "280", detail: "Record add failed" },
          })
        );

      await expect(setVercelARecord("test.online")).rejects.toThrow(
        "NameSilo DNS add error 280: Record add failed"
      );
    }, 10000);

    it("throws on HTTP error when listing records", async () => {
      const { setVercelARecord } = await import("./namesilo");

      mockFetch.mockResolvedValueOnce(createMockResponse({}, false, 500));

      await expect(setVercelARecord("test.online")).rejects.toThrow("NameSilo DNS list error: 500");
    });

    it("throws on API error when listing records", async () => {
      const { setVercelARecord } = await import("./namesilo");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          reply: { code: "110", detail: "Invalid API key" },
        })
      );

      await expect(setVercelARecord("test.online")).rejects.toThrow(
        "NameSilo DNS list error 110: Invalid API key"
      );
    });

    it("handles missing resource_record in list response (adds new record)", async () => {
      vi.useRealTimers();
      const { setVercelARecord } = await import("./namesilo");

      // 1. List records with NO resource_record property
      // 2. Add record
      // 3. Verify record
      mockFetch
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" }, // No resource_record property
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" },
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: {
              code: "300",
              detail: "success",
              resource_record: [
                {
                  record_id: "new-123",
                  type: "A",
                  host: "@",
                  value: "76.76.21.21",
                },
              ],
            },
          })
        );

      await setVercelARecord("test.online");

      expect(mockFetch).toHaveBeenCalledTimes(3);
      const addUrl = mockFetch.mock.calls[1][0] as string;
      expect(addUrl).toContain("dnsAddRecord");
      expect(addUrl).toContain("rrvalue=76.76.21.21");
    }, 10000);
  });

  describe("listOwnedDomains", () => {
    it("returns list of owned domains", async () => {
      const { listOwnedDomains } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            domains: [
              { domain: "test1.online", created: "2024-01-01", expires: "2025-01-01" },
              { domain: "test2.online", created: "2024-02-01", expires: "2025-02-01" },
            ],
          },
        })
      );

      const result = await listOwnedDomains();

      expect(result).toHaveLength(2);
      expect(result[0].domain).toBe("test1.online");
      expect(result[0].created).toBe("2024-01-01");
      expect(result[1].domain).toBe("test2.online");
    });

    it("handles single domain response", async () => {
      const { listOwnedDomains } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            domains: [{ domain: "only-one.online", created: "2024-01-01", expires: "2025-01-01" }],
          },
        })
      );

      const result = await listOwnedDomains();

      expect(result).toHaveLength(1);
      expect(result[0].domain).toBe("only-one.online");
    });

    it("returns empty array when no domains", async () => {
      const { listOwnedDomains } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            // No domains property
          },
        })
      );

      const result = await listOwnedDomains();

      expect(result).toEqual([]);
    });

    it.each([
      {
        desc: "HTTP error",
        response: { ok: false, status: 500 },
        error: "NameSilo API error: 500",
      },
      {
        desc: "API error",
        response: { reply: { code: "110", detail: "Invalid API key" } },
        error: "NameSilo error 110: Invalid API key",
      },
    ])("throws on $desc", async ({ response, error }) => {
      const { listOwnedDomains } = await import("./namesilo");

      if ("ok" in response) {
        mockFetch.mockResolvedValue(createMockResponse({}, false, response.status));
      } else {
        mockFetch.mockResolvedValue(createMockResponse(response));
      }

      await expect(listOwnedDomains()).rejects.toThrow(error);
    });
  });

  describe("getDomainInfo", () => {
    it("returns domain info", async () => {
      const { getDomainInfo } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            created: "2024-01-01",
            expires: "2025-01-01",
            status: "Active",
            locked: "Yes",
            private: "No",
            auto_renew: "Yes",
          },
        })
      );

      const result = await getDomainInfo("test.online");

      expect(result).toEqual({
        domain: "test.online",
        created: "2024-01-01",
        expires: "2025-01-01",
        status: "Active",
        locked: true,
        private: false,
        auto_renew: true,
      });
    });

    it("returns null for non-existent domain", async () => {
      const { getDomainInfo } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "261", detail: "Domain not found" },
        })
      );

      const result = await getDomainInfo("nonexistent.online");

      expect(result).toBeNull();
    });

    it("handles missing optional fields", async () => {
      const { getDomainInfo } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            // Minimal response
          },
        })
      );

      const result = await getDomainInfo("test.online");

      expect(result).toEqual({
        domain: "test.online",
        created: "",
        expires: "",
        status: "Unknown",
        locked: false,
        private: false,
        auto_renew: false,
      });
    });

    it("throws on HTTP error", async () => {
      const { getDomainInfo } = await import("./namesilo");

      mockFetch.mockResolvedValue(createMockResponse({}, false, 500));

      await expect(getDomainInfo("test.online")).rejects.toThrow("NameSilo API error: 500");
    });
  });

  describe("verifyDomainOwnership", () => {
    it("returns { owned: true } when domain is owned", async () => {
      const { verifyDomainOwnership } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            domains: [
              { domain: "test.online", created: "2024-01-01", expires: "2025-01-01" },
              { domain: "other.online", created: "2024-01-01", expires: "2025-01-01" },
            ],
          },
        })
      );

      const result = await verifyDomainOwnership("test.online");

      expect(result.owned).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: true } with case-insensitive matching", async () => {
      const { verifyDomainOwnership } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            domains: [{ domain: "TEST.ONLINE", created: "2024-01-01", expires: "2025-01-01" }],
          },
        })
      );

      const result = await verifyDomainOwnership("test.online");

      expect(result.owned).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: false } when domain is not owned", async () => {
      const { verifyDomainOwnership } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            domains: [{ domain: "other.online", created: "2024-01-01", expires: "2025-01-01" }],
          },
        })
      );

      const result = await verifyDomainOwnership("test.online");

      expect(result.owned).toBe(false);
      expect(result.error).toBeUndefined();
    });

    it("returns { owned: false, error } on API error", async () => {
      const { verifyDomainOwnership } = await import("./namesilo");

      mockFetch.mockRejectedValue(new Error("API error"));

      const result = await verifyDomainOwnership("test.online");

      expect(result.owned).toBe(false);
      expect(result.error).toBe("API error");
    });
  });

  describe("getDnsRecords", () => {
    it("returns list of DNS records", async () => {
      const { getDnsRecords } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            resource_record: [
              {
                record_id: "r1",
                type: "A",
                host: "test.online",
                value: "76.76.21.21",
                ttl: 3600,
              },
              {
                record_id: "r2",
                type: "TXT",
                host: "_vercel.test.online",
                value: "verify=abc123",
                ttl: "3600", // String TTL
              },
            ],
          },
        })
      );

      const result = await getDnsRecords("test.online");

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        record_id: "r1",
        type: "A",
        host: "test.online",
        value: "76.76.21.21",
        ttl: 3600,
        distance: undefined,
      });
      expect(result[1].ttl).toBe(3600); // String converted to number
    });

    it("handles MX records with distance", async () => {
      const { getDnsRecords } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            resource_record: [
              {
                record_id: "mx1",
                type: "MX",
                host: "test.online",
                value: "mail.test.online",
                ttl: 3600,
                distance: 10,
              },
              {
                record_id: "mx2",
                type: "MX",
                host: "test.online",
                value: "mail2.test.online",
                ttl: 3600,
                distance: "20", // String distance
              },
            ],
          },
        })
      );

      const result = await getDnsRecords("test.online");

      expect(result[0].distance).toBe(10);
      expect(result[1].distance).toBe(20);
    });

    it("returns empty array when no records", async () => {
      const { getDnsRecords } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            // No resource_record
          },
        })
      );

      const result = await getDnsRecords("test.online");

      expect(result).toEqual([]);
    });

    it.each([
      {
        desc: "HTTP error",
        response: { ok: false, status: 500 },
        error: "NameSilo API error: 500",
      },
      {
        desc: "API error",
        response: { reply: { code: "110", detail: "Invalid API key" } },
        error: "NameSilo DNS error 110: Invalid API key",
      },
    ])("throws on $desc", async ({ response, error }) => {
      const { getDnsRecords } = await import("./namesilo");

      if ("ok" in response) {
        mockFetch.mockResolvedValue(createMockResponse({}, false, response.status));
      } else {
        mockFetch.mockResolvedValue(createMockResponse(response));
      }

      await expect(getDnsRecords("test.online")).rejects.toThrow(error);
    });
  });

  // ============================================================================
  // getAccountBalance Tests
  // ============================================================================

  describe("getAccountBalance", () => {
    it("returns balance as number", async () => {
      const { getAccountBalance } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            balance: "42.50",
          },
        })
      );

      const result = await getAccountBalance();

      expect(result).toBe(42.5);
    });

    it("handles numeric balance field", async () => {
      const { getAccountBalance } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            balance: 100.25,
          },
        })
      );

      const result = await getAccountBalance();

      expect(result).toBe(100.25);
    });

    it("handles zero balance", async () => {
      const { getAccountBalance } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            balance: "0",
          },
        })
      );

      const result = await getAccountBalance();

      expect(result).toBe(0);
    });

    it("throws when balance field is missing", async () => {
      const { getAccountBalance } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            // No balance field
          },
        })
      );

      await expect(getAccountBalance()).rejects.toThrow("NameSilo API did not return balance");
    });

    it("throws on API error", async () => {
      const { getAccountBalance } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "110",
            detail: "Invalid API key",
          },
        })
      );

      await expect(getAccountBalance()).rejects.toThrow("NameSilo error 110: Invalid API key");
    });

    it("retries on rate limit (code 210)", async () => {
      vi.useFakeTimers();
      const { getAccountBalance } = await import("./namesilo");

      // First call: rate limited
      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          reply: {
            code: "210",
            detail: "Rate limited",
          },
        })
      );

      // Second call: success
      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            balance: "50.00",
          },
        })
      );

      const promise = getAccountBalance();

      // Advance timers for rate limit delay + exponential backoff
      await vi.advanceTimersByTimeAsync(2000);

      const result = await promise;

      expect(result).toBe(50);
      expect(mockFetch).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });
  });
});
