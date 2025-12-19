/**
 * Domain Check API Route Tests
 */

import { describe, it, expect, vi, beforeEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { getTlds } from "@/config/tlds";

// Mock dependencies
vi.mock("@/lib/namesilo", () => ({
  checkAvailability: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getDomainByName: vi.fn(),
  insertLog: vi.fn(),
}));

// Helper to create test request
function createRequest(domain: string): NextRequest {
  return new NextRequest(
    new URL(`http://localhost/api/domains/check?domain=${encodeURIComponent(domain)}`),
    { method: "GET" }
  );
}

describe("GET /api/domains/check", () => {
  let mockNamesilo: { checkAvailability: Mock };
  let mockSupabase: { getDomainByName: Mock; insertLog: Mock };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockNamesilo = await import("@/lib/namesilo") as unknown as typeof mockNamesilo;
    mockSupabase = await import("@/lib/supabase") as unknown as typeof mockSupabase;
    mockSupabase.insertLog.mockResolvedValue(undefined);
  });

  it("returns 400 when domain parameter is missing", async () => {
    const request = new NextRequest(
      new URL("http://localhost/api/domains/check"),
      { method: "GET" }
    );

    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("Missing domain parameter");
  });

  it("returns 400 for invalid domain format", async () => {
    const request = createRequest("ab"); // Too short

    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("Domain must be at least 3 characters");
  });

  it("returns alreadyManaged when domain exists in system", async () => {
    mockSupabase.getDomainByName.mockResolvedValue({ id: "123", domain: "mydomain.online" });

    const request = createRequest("mydomain.online");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.available).toBe(false);
    expect(json.alreadyManaged).toBe(true);
    expect(json.reason).toBe("Domain is already managed in this system");
  });

  it("returns available domain with price", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [
        { domain: "newdomain.online", price: 2.99, premium: 0, renew: 8.99 },
      ],
      unavailable: [],
    });

    const request = createRequest("newdomain.online");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.available).toBe(true);
    expect(json.domain).toBe("newdomain.online");
    expect(json.price).toBe(2.99);
    expect(json.isPremium).toBe(false);
  });

  it("returns premium flag for premium domains", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [
        { domain: "premium.online", price: 199.99, premium: 1, renew: 19.99 },
      ],
      unavailable: [],
    });

    const request = createRequest("premium.online");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.available).toBe(true);
    expect(json.isPremium).toBe(true);
  });

  it("returns unavailable for taken domains", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [],
      unavailable: ["taken.online"],
    });

    const request = createRequest("taken.online");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.available).toBe(false);
    expect(json.reason).toBe("Domain is already registered by someone else");
  });

  it("handles API errors gracefully", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockRejectedValue(new Error("API timeout"));

    const request = createRequest("mydomain.online");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("API timeout");
  });

  it("adds default TLD when not provided", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [
        { domain: "mydomain.online", price: 2.99, premium: 0, renew: 8.99 },
      ],
      unavailable: [],
    });

    const request = createRequest("mydomain");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.domain).toBe("mydomain.online");
    expect(mockNamesilo.checkAvailability).toHaveBeenCalledWith(["mydomain.online"]);
  });

  // Edge case tests (Issue #115)
  describe("edge cases", () => {
    it("returns 400 for empty string domain", async () => {
      const request = createRequest("");

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Missing domain parameter");
    });

    it("returns 400 for whitespace-only domain", async () => {
      const request = createRequest("   ");

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Domain must be at least 3 characters");
    });

    it("returns 400 for domain with invalid characters", async () => {
      const request = createRequest("my_domain!@#");

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Domain can only contain letters, numbers, and hyphens");
    });

    it("handles domain with uppercase letters (case insensitive)", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [
          { domain: "mydomain.online", price: 2.99, premium: 0, renew: 8.99 },
        ],
        unavailable: [],
      });

      const request = createRequest("MyDomain.Online");
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      // Should normalize to lowercase
      expect(json.domain).toBe("mydomain.online");
    });

    it("returns 400 for TLD-only input (e.g., '.online')", async () => {
      // Use configured TLD to make test flexible
      const tld = getTlds()[0];
      const request = createRequest(`.${tld}`);

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Domain must be at least 3 characters");
    });

    it("returns unknown status when domain not in available or unavailable list", async () => {
      // Edge case: NameSilo returns neither available nor unavailable
      // (Could happen with invalid TLD or API anomaly)
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [], // Not in available list
        unavailable: [], // Not in unavailable list either
      });

      const request = createRequest("mystery.online");
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.available).toBe(false);
      expect(json.reason).toBe("Unable to determine availability");
      expect(mockSupabase.insertLog).toHaveBeenCalledWith(
        "warn",
        "Unknown status for: mystery.online",
        { domain: "mystery.online" }
      );
    });

    // Issue #156 edge cases
    it("rejects domain with trailing dot", async () => {
      const request = createRequest("example.online.");

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Invalid domain format");
    });

    it("allows consecutive hyphens (valid for punycode)", async () => {
      // Consecutive hyphens are valid (used in internationalized domain names)
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "my--domain.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });

      const request = createRequest("my--domain.online");
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.available).toBe(true);
      expect(json.domain).toBe("my--domain.online");
    });

    it("allows numeric-only domain labels", async () => {
      // Pure numeric labels are valid (e.g., "123.online")
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "12345.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });

      const request = createRequest("12345.online");
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.available).toBe(true);
      expect(json.domain).toBe("12345.online");
    });

    it("rejects domain label exceeding 63 characters via route", async () => {
      const longLabel = "a".repeat(64);
      const request = createRequest(`${longLabel}.online`);

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Domain must be at most 63 characters");
    });

    it("handles non-Error thrown values", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockRejectedValue("string error");

      const request = createRequest("mydomain.online");
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Unknown error");
    });
  });
});
