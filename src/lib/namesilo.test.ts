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

    it("throws on API error code", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "110",
            detail: "Invalid API key",
          },
        })
      );

      await expect(checkAvailability(["test.online"])).rejects.toThrow(
        "NameSilo error 110: Invalid API key"
      );
    });

    it("throws on HTTP error", async () => {
      const { checkAvailability } = await import("./namesilo");

      mockFetch.mockResolvedValue(createMockResponse({}, false, 500));

      await expect(checkAvailability(["test.online"])).rejects.toThrow(
        "NameSilo API error: 500"
      );
    });

    it("throws when API key is missing", async () => {
      vi.stubEnv("NAMESILO_API_KEY", "");
      vi.resetModules();

      const { checkAvailability } = await import("./namesilo");

      await expect(checkAvailability(["test.online"])).rejects.toThrow(
        "Missing NAMESILO_API_KEY"
      );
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

  describe("findAvailableDomain", () => {
    it("returns first available non-premium domain under budget", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
              { domain: "test9.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
            ],
          },
        })
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result).not.toBeNull();
      expect(result?.domain).toBe("test.online");
    });

    it("returns null when all domains are unavailable", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            unavailable: ["test.online", "test9.online"],
          },
        })
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result).toBeNull();
    });

    it("filters out premium domains", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test.online", price: 299, renew: 299, premium: 1, duration: 1 }, // Premium
              { domain: "test9.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 }, // Not premium
            ],
          },
        })
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result?.domain).toBe("test9.online");
    });

    it("filters out domains over budget", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test.online", price: 10.99, renew: 10.99, premium: 0, duration: 1 }, // Over $5
              { domain: "test9.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 }, // Under $5
            ],
          },
        })
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result?.domain).toBe("test9.online");
    });

    it("returns null when all available domains are over budget", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test.online", price: 10.99, renew: 10.99, premium: 0, duration: 1 },
              { domain: "test9.online", price: 8.99, renew: 8.99, premium: 0, duration: 1 },
            ],
          },
        })
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result).toBeNull();
    });

    it("returns null when all available domains are premium", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test.online", price: 2.99, renew: 299, premium: 1, duration: 1 },
              { domain: "test9.online", price: 2.99, renew: 299, premium: 1, duration: 1 },
            ],
          },
        })
      );

      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      expect(result).toBeNull();
    });

    it("returns null for empty candidates array", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      const result = await findAvailableDomain([], 5);

      expect(result).toBeNull();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("respects candidate order - returns first match", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              // API returns them in different order
              { domain: "test9.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
              { domain: "test.online", price: 2.99, renew: 8.99, premium: 0, duration: 1 },
            ],
          },
        })
      );

      // Candidates in our preferred order
      const result = await findAvailableDomain(["test.online", "test9.online"], 5);

      // Should return test.online because it's first in candidates list
      expect(result?.domain).toBe("test.online");
    });

    it("accepts domain at exact price limit", async () => {
      const { findAvailableDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: 300,
            detail: "success",
            available: [
              { domain: "test.online", price: 5.00, renew: 8.99, premium: 0, duration: 1 },
            ],
          },
        })
      );

      const result = await findAvailableDomain(["test.online"], 5);

      expect(result).not.toBeNull();
      expect(result?.domain).toBe("test.online");
    });
  });

  describe("registerDomain", () => {
    it("returns success response on successful registration", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            message: "Domain registered successfully",
            order_amount: "2.99",
          },
        })
      );

      const result = await registerDomain("test.online");

      expect(result.code).toBe("300");
      expect(result.detail).toBe("success");
      expect(result.domain).toBe("test.online");
      expect(result.order_amount).toBe("2.99");
    });

    it("returns error response for failed registration", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: {
            code: "261",
            detail: "Domain is not available",
          },
        })
      );

      const result = await registerDomain("taken.online");

      expect(result.code).toBe("261");
      expect(result.detail).toBe("Domain is not available");
    });

    it("throws on HTTP error", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(createMockResponse({}, false, 500));

      await expect(registerDomain("test.online")).rejects.toThrow(
        "NameSilo API error: 500"
      );
    });

    it("constructs correct API URL", async () => {
      const { registerDomain } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "300", detail: "success", order_amount: "2.99" },
        })
      );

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

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "300", detail: "success" },
        })
      );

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

    it("throws on API error", async () => {
      const { addDnsRecord } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "280", detail: "DNS record already exists" },
        })
      );

      await expect(
        addDnsRecord("test.online", "TXT", "_vercel", "verify-token")
      ).rejects.toThrow("NameSilo DNS error 280: DNS record already exists");
    });

    it("extracts root domain from full domain", async () => {
      const { addDnsRecord } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "300", detail: "success" },
        })
      );

      await addDnsRecord("_vercel.test.online", "TXT", "_vercel", "verify-token");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      // Should use "test.online" as the domain parameter
      expect(calledUrl).toContain("domain=test.online");
    });
  });

  describe("setVercelARecord", () => {
    it("adds A record when none exists", async () => {
      // Use real timers for this test (multiple sequential rate-limited calls)
      vi.useRealTimers();

      const { setVercelARecord } = await import("./namesilo");

      // First call: list records (empty)
      // Second call: add record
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
        );

      await setVercelARecord("test.online");

      expect(mockFetch).toHaveBeenCalledTimes(2);
      const addUrl = mockFetch.mock.calls[1][0] as string;
      expect(addUrl).toContain("dnsAddRecord");
      expect(addUrl).toContain("rrtype=A");
      expect(addUrl).toContain("rrvalue=76.76.21.21");
    }, 10000); // 10s timeout for rate-limited calls

    it("skips adding when Vercel A record already exists", async () => {
      const { setVercelARecord } = await import("./namesilo");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          reply: {
            code: "300",
            detail: "success",
            resource_record: [
              {
                record_id: "123",
                type: "A",
                host: "test.online",
                value: "76.76.21.21", // Already points to Vercel
              },
            ],
          },
        })
      );

      await setVercelARecord("test.online");

      // Should only call list, not add
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("deletes old A record before adding Vercel record", async () => {
      // Use real timers for this test (multiple sequential rate-limited calls)
      vi.useRealTimers();

      const { setVercelARecord } = await import("./namesilo");

      mockFetch
        .mockResolvedValueOnce(
          createMockResponse({
            reply: {
              code: "300",
              detail: "success",
              resource_record: [
                {
                  record_id: "old-123",
                  type: "A",
                  host: "test.online",
                  value: "1.2.3.4", // Old IP
                },
              ],
            },
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" },
          })
        )
        .mockResolvedValueOnce(
          createMockResponse({
            reply: { code: "300", detail: "success" },
          })
        );

      await setVercelARecord("test.online");

      expect(mockFetch).toHaveBeenCalledTimes(3);

      // Second call should be delete
      const deleteUrl = mockFetch.mock.calls[1][0] as string;
      expect(deleteUrl).toContain("dnsDeleteRecord");
      expect(deleteUrl).toContain("rrid=old-123");

      // Third call should be add
      const addUrl = mockFetch.mock.calls[2][0] as string;
      expect(addUrl).toContain("dnsAddRecord");
    }, 10000); // 10s timeout for rate-limited calls
  });

  describe("changeNameServers", () => {
    it("updates nameservers successfully", async () => {
      const { changeNameServers } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "300", detail: "success" },
        })
      );

      await changeNameServers("test.online", [
        "ns1.vercel-dns.com",
        "ns2.vercel-dns.com",
      ]);

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).toContain("changeNameServers");
      expect(calledUrl).toContain("ns1=ns1.vercel-dns.com");
      expect(calledUrl).toContain("ns2=ns2.vercel-dns.com");
    });

    it("limits nameservers to 13", async () => {
      const { changeNameServers } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "300", detail: "success" },
        })
      );

      const nameservers = Array.from({ length: 20 }, (_, i) => `ns${i + 1}.example.com`);
      await changeNameServers("test.online", nameservers);

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      // Should only have ns1 through ns13
      expect(calledUrl).toContain("ns13=");
      expect(calledUrl).not.toContain("ns14=");
    });

    it("throws on API error", async () => {
      const { changeNameServers } = await import("./namesilo");

      mockFetch.mockResolvedValue(
        createMockResponse({
          reply: { code: "261", detail: "Domain not found" },
        })
      );

      await expect(
        changeNameServers("notowned.online", ["ns1.vercel-dns.com"])
      ).rejects.toThrow("NameSilo nameserver error 261: Domain not found");
    });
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

      await expect(checkAvailability(["test.online"])).rejects.toThrow(
        "Network connection failed"
      );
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
  });
});
