/**
 * Tests for domain action handlers
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { executeDomainAction, domainActionHandlers } from "./domain-actions";
import type { ActionType } from "@/types/domain";

describe("domain-actions", () => {
  const mockFetch = vi.fn();
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = mockFetch;
    mockFetch.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const defaultParams = {
    domain: "example.online",
    authToken: "test-token",
  };

  const createMockResponse = (data: unknown, ok = true) => ({
    ok,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  });

  describe("disable/enable actions", () => {
    it("calls disable endpoint with disabled=true", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("disable", defaultParams);

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/disable",
        expect.objectContaining({
          method: "POST",
          headers: {
            Authorization: "Bearer test-token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ disabled: true }),
        })
      );
    });

    it("calls disable endpoint with disabled=false for enable", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("enable", defaultParams);

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/disable",
        expect.objectContaining({
          body: JSON.stringify({ disabled: false }),
        })
      );
    });
  });

  describe("redirect action", () => {
    it("calls redirect endpoint with payload URL", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("redirect", {
        ...defaultParams,
        payload: "https://example.com",
      });

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/redirect",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ redirectUrl: "https://example.com" }),
        })
      );
    });

    it("handles null payload to clear redirect", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("redirect", {
        ...defaultParams,
        payload: null,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/redirect",
        expect.objectContaining({
          body: JSON.stringify({ redirectUrl: null }),
        })
      );
    });
  });

  describe("dns action", () => {
    it("calls dns endpoint and returns dnsDetails on success", async () => {
      const mockDnsResponse = {
        success: true,
        records: [{ type: "A", host: "@", value: "76.76.21.21" }],
        verification: { txtHost: "_vercel", txtValue: "abc123", verified: true },
        vercel: { added: true, verified: true },
        expectedARecord: "76.76.21.21",
      };

      mockFetch.mockResolvedValueOnce(createMockResponse(mockDnsResponse));

      const result = await executeDomainAction("dns", defaultParams);

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/dns",
        expect.objectContaining({
          headers: { Authorization: "Bearer test-token" },
        })
      );

      expect(result.success).toBe(true);
      expect((result as { dnsDetails?: unknown }).dnsDetails).toEqual({
        records: mockDnsResponse.records,
        verification: mockDnsResponse.verification,
        vercel: mockDnsResponse.vercel,
        expectedARecord: "76.76.21.21",
      });
    });

    it("uses VERCEL_IP as default expectedARecord", async () => {
      const mockDnsResponse = {
        success: true,
        records: [{ type: "A", host: "@", value: "76.76.21.21" }],
        verification: { txtHost: "_vercel", txtValue: "abc123", verified: true },
        vercel: { added: true, verified: true },
        // No expectedARecord provided
      };

      mockFetch.mockResolvedValueOnce(createMockResponse(mockDnsResponse));

      const result = await executeDomainAction("dns", defaultParams);
      expect(
        (result as { dnsDetails?: { expectedARecord: string } }).dnsDetails?.expectedARecord
      ).toBe("76.76.21.21");
    });
  });

  describe("refresh action", () => {
    it("calls refresh endpoint with POST method", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("refresh", defaultParams);

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/refresh",
        expect.objectContaining({
          method: "POST",
          headers: { Authorization: "Bearer test-token" },
        })
      );
    });
  });

  describe("remove action", () => {
    it("calls remove endpoint with DELETE method", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("remove", defaultParams);

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/example.online/remove",
        expect.objectContaining({
          method: "DELETE",
          headers: { Authorization: "Bearer test-token" },
        })
      );
    });
  });

  describe("domainActionHandlers", () => {
    it("has handlers for all action types", () => {
      const expectedActions: ActionType[] = [
        "disable",
        "enable",
        "redirect",
        "dns",
        "refresh",
        "remove",
      ];

      for (const action of expectedActions) {
        expect(domainActionHandlers[action]).toBeInstanceOf(Function);
      }
    });
  });

  describe("URL encoding", () => {
    it("properly encodes domain names with special characters", async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({ success: true }));

      await executeDomainAction("refresh", {
        ...defaultParams,
        domain: "test+domain.online",
      });

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/domains/test%2Bdomain.online/refresh",
        expect.any(Object)
      );
    });
  });

  describe("HTTP error handling", () => {
    it("throws error on non-2xx response", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve("Internal Server Error"),
      });

      await expect(executeDomainAction("refresh", defaultParams)).rejects.toThrow(
        "HTTP 500: Internal Server Error"
      );
    });

    it("handles empty error body gracefully", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: () => Promise.resolve(""),
      });

      await expect(executeDomainAction("refresh", defaultParams)).rejects.toThrow("HTTP 404");
    });
  });
});
