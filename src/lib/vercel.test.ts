/**
 * Vercel API Unit Tests
 *
 * All HTTP requests are mocked via global.fetch.
 * Tests focus on:
 * - Domain addition and verification
 * - Response parsing
 * - Error handling
 * - TXT record extraction
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { createMockResponse } from "@/test/helpers";

// Store original fetch
const originalFetch = global.fetch;

describe("vercel", () => {
  let mockFetch: Mock;

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("VERCEL_TOKEN", "test-vercel-token");
    vi.stubEnv("TARGET_PROJECT_ID", "test-project-id");
    vi.stubEnv("VERCEL_TEAM_ID", "test-team-id");

    // Reset modules to clear any cached state
    vi.resetModules();

    // Mock fetch
    mockFetch = vi.fn();
    global.fetch = mockFetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("addDomainToProject", () => {
    it("adds domain successfully and returns result", async () => {
      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          apexName: "test.online",
          projectId: "test-project-id",
          verified: false,
          verification: [
            {
              type: "TXT",
              domain: "_vercel.test.online",
              value: "vc-domain-verify=abc123",
              reason: "pending_domain_verification",
            },
          ],
        })
      );

      const result = await addDomainToProject("test.online");

      expect(result.name).toBe("test.online");
      expect(result.verified).toBe(false);
      expect(result.verification).toHaveLength(1);
      expect(result.verification?.[0].type).toBe("TXT");
    });

    it("returns verified domain without verification challenges", async () => {
      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "verified.online",
          apexName: "verified.online",
          projectId: "test-project-id",
          verified: true,
        })
      );

      const result = await addDomainToProject("verified.online");

      expect(result.verified).toBe(true);
      expect(result.verification).toBeUndefined();
    });

    it("throws on API error", async () => {
      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({ error: "Domain already exists" }, false, 409)
      );

      await expect(addDomainToProject("existing.online")).rejects.toThrow(
        'Vercel API error 409: {"error":"Domain already exists"}'
      );
    });

    it("uses correct API endpoint with team ID", async () => {
      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          apexName: "test.online",
          projectId: "test-project-id",
          verified: false,
        })
      );

      await addDomainToProject("test.online");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).toContain("/v10/projects/test-project-id/domains");
      expect(calledUrl).toContain("teamId=test-team-id");
    });

    it("works without team ID", async () => {
      vi.stubEnv("VERCEL_TEAM_ID", "");
      vi.resetModules();

      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          apexName: "test.online",
          projectId: "test-project-id",
          verified: false,
        })
      );

      await addDomainToProject("test.online");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).not.toContain("teamId");
    });

    it("sends domain name in request body", async () => {
      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          apexName: "test.online",
          projectId: "test-project-id",
          verified: false,
        })
      );

      await addDomainToProject("test.online");

      const requestOptions = mockFetch.mock.calls[0][1] as RequestInit;
      expect(requestOptions.method).toBe("POST");
      expect(requestOptions.body).toBe(JSON.stringify({ name: "test.online" }));
    });

    it("throws when VERCEL_TOKEN is missing", async () => {
      vi.stubEnv("VERCEL_TOKEN", "");
      vi.resetModules();

      const { addDomainToProject } = await import("./vercel");

      await expect(addDomainToProject("test.online")).rejects.toThrow(
        "Missing VERCEL_TOKEN"
      );
    });

    it("throws when TARGET_PROJECT_ID is missing", async () => {
      vi.stubEnv("TARGET_PROJECT_ID", "");
      vi.resetModules();

      const { addDomainToProject } = await import("./vercel");

      await expect(addDomainToProject("test.online")).rejects.toThrow(
        "Missing TARGET_PROJECT_ID"
      );
    });

    it("sends Authorization header with Bearer token", async () => {
      const { addDomainToProject } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          apexName: "test.online",
          projectId: "test-project-id",
          verified: false,
        })
      );

      await addDomainToProject("test.online");

      const requestOptions = mockFetch.mock.calls[0][1] as RequestInit;
      expect(requestOptions.headers).toBeDefined();

      // Check Authorization header
      const headers = requestOptions.headers as Record<string, string>;
      expect(headers["Authorization"]).toBe("Bearer test-vercel-token");
    });
  });

  describe("verifyDomain", () => {
    it("verifies domain successfully", async () => {
      const { verifyDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          verified: true,
        })
      );

      const result = await verifyDomain("test.online");

      expect(result.name).toBe("test.online");
      expect(result.verified).toBe(true);
    });

    it("returns unverified status when verification fails", async () => {
      const { verifyDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          verified: false,
        })
      );

      const result = await verifyDomain("test.online");

      expect(result.verified).toBe(false);
    });

    it("throws on API error", async () => {
      const { verifyDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({ error: "Verification failed" }, false, 400)
      );

      await expect(verifyDomain("test.online")).rejects.toThrow(
        "Vercel verify error 400"
      );
    });

    it("uses correct API endpoint", async () => {
      const { verifyDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({ name: "test.online", verified: true })
      );

      await verifyDomain("test.online");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).toContain("/v9/projects/test-project-id/domains/test.online/verify");
      expect(calledUrl).toContain("teamId=test-team-id");
    });
  });

  describe("getDomainStatus", () => {
    it("returns domain status when found", async () => {
      const { getDomainStatus } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          apexName: "test.online",
          projectId: "test-project-id",
          verified: true,
        })
      );

      const result = await getDomainStatus("test.online");

      expect(result).not.toBeNull();
      expect(result?.name).toBe("test.online");
      expect(result?.verified).toBe(true);
    });

    it("returns null when domain not found (404)", async () => {
      const { getDomainStatus } = await import("./vercel");

      mockFetch.mockResolvedValue(createMockResponse({}, false, 404));

      const result = await getDomainStatus("notfound.online");

      expect(result).toBeNull();
    });

    it("throws on other errors", async () => {
      const { getDomainStatus } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({ error: "Server error" }, false, 500)
      );

      await expect(getDomainStatus("test.online")).rejects.toThrow(
        "Vercel status error 500"
      );
    });

    it("uses correct API endpoint", async () => {
      const { getDomainStatus } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({
          name: "test.online",
          verified: true,
          apexName: "test.online",
          projectId: "test-project-id",
        })
      );

      await getDomainStatus("test.online");

      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).toContain("/v9/projects/test-project-id/domains/test.online");
      expect(calledUrl).not.toContain("/verify");
    });
  });

  describe("removeDomain", () => {
    it("removes domain successfully", async () => {
      const { removeDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(createMockResponse({}, true, 200));

      // Should not throw
      await removeDomain("test.online");

      // Verify SPECIFIC URL was called
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/v9/projects/"),
        expect.objectContaining({ method: "DELETE" })
      );
      expect(mockFetch.mock.calls[0][0]).toContain("test.online");
    });

    it("succeeds silently when domain not found (404)", async () => {
      const { removeDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(createMockResponse({}, false, 404));

      // Should not throw
      await removeDomain("notfound.online");

      // Verify SPECIFIC URL was called even for 404
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("notfound.online"),
        expect.objectContaining({ method: "DELETE" })
      );
    });

    it("throws on other errors", async () => {
      const { removeDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(
        createMockResponse({ error: "Forbidden" }, false, 403)
      );

      await expect(removeDomain("test.online")).rejects.toThrow(
        "Vercel remove error 403"
      );
    });

    it("uses DELETE method", async () => {
      const { removeDomain } = await import("./vercel");

      mockFetch.mockResolvedValue(createMockResponse({}, true, 200));

      await removeDomain("test.online");

      const requestOptions = mockFetch.mock.calls[0][1] as RequestInit;
      expect(requestOptions.method).toBe("DELETE");
    });
  });

  describe("parseVerificationInfo", () => {
    it("extracts TXT verification host and value", async () => {
      const { parseVerificationInfo } = await import("./vercel");

      const result = parseVerificationInfo({
        name: "test.online",
        apexName: "test.online",
        projectId: "test-project-id",
        verified: false,
        verification: [
          {
            type: "TXT",
            domain: "_vercel.test.online",
            value: "vc-domain-verify=abc123",
            reason: "pending_domain_verification",
          },
        ],
      });

      expect(result).not.toBeNull();
      expect(result?.host).toBe("_vercel");
      expect(result?.value).toBe("vc-domain-verify=abc123");
    });

    it("returns null when no verification array", async () => {
      const { parseVerificationInfo } = await import("./vercel");

      const result = parseVerificationInfo({
        name: "test.online",
        apexName: "test.online",
        projectId: "test-project-id",
        verified: true,
      });

      expect(result).toBeNull();
    });

    it("returns null when verification array is empty", async () => {
      const { parseVerificationInfo } = await import("./vercel");

      const result = parseVerificationInfo({
        name: "test.online",
        apexName: "test.online",
        projectId: "test-project-id",
        verified: false,
        verification: [],
      });

      expect(result).toBeNull();
    });

    it("returns null when no TXT verification", async () => {
      const { parseVerificationInfo } = await import("./vercel");

      const result = parseVerificationInfo({
        name: "test.online",
        apexName: "test.online",
        projectId: "test-project-id",
        verified: false,
        verification: [
          {
            type: "CNAME",
            domain: "test.online",
            value: "cname.vercel-dns.com",
            reason: "pending",
          },
        ],
      });

      expect(result).toBeNull();
    });

    it("extracts host from full domain correctly", async () => {
      const { parseVerificationInfo } = await import("./vercel");

      // Test with different domain formats
      const result = parseVerificationInfo({
        name: "sub.example.online",
        apexName: "example.online",
        projectId: "test-project-id",
        verified: false,
        verification: [
          {
            type: "TXT",
            domain: "_vercel.sub.example.online",
            value: "verify-token",
            reason: "pending",
          },
        ],
      });

      // Should extract "_vercel" as the host part
      expect(result?.host).toBe("_vercel");
    });
  });

  describe("VERCEL_NAMESERVERS constant", () => {
    it("exports correct nameservers", async () => {
      const { VERCEL_NAMESERVERS } = await import("./vercel");

      expect(VERCEL_NAMESERVERS).toEqual([
        "ns1.vercel-dns.com",
        "ns2.vercel-dns.com",
      ]);
    });
  });
});
