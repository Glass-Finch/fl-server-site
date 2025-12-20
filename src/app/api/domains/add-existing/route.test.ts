/**
 * Add Existing Domain API Route Tests
 *
 * Tests verify SPECIFIC values and behavior, not just that calls were made.
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// Mock ALL dependencies
vi.mock("@/lib/namesilo", () => ({
  verifyDomainOwnership: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getDomainByName: vi.fn(),
  insertDomain: vi.fn(),
  insertLog: vi.fn(),
}));

vi.mock("@/lib/vercel", () => ({
  addDomainToProject: vi.fn(),
}));

// Helper to create test request
function createRequest(
  body: { domain: string },
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/add-existing"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/domains/add-existing", () => {
  let mockNamesilo: { verifyDomainOwnership: Mock };
  let mockSupabase: { getDomainByName: Mock; insertDomain: Mock; insertLog: Mock };
  let mockVercel: { addDomainToProject: Mock };

  const originalEnv = process.env;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockNamesilo = (await import("@/lib/namesilo")) as unknown as typeof mockNamesilo;
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockVercel = (await import("@/lib/vercel")) as unknown as typeof mockVercel;

    mockSupabase.insertLog.mockResolvedValue(undefined);
    mockVercel.addDomainToProject.mockResolvedValue({ name: "music.online", verified: false });

    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  // Auth tests (401 scenarios) are covered in auth.test.ts - see route-utils.test.ts pattern

  it("returns 400 when domain parameter is missing", async () => {
    const request = new NextRequest(new URL("http://localhost/api/domains/add-existing"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-secret",
      },
      body: JSON.stringify({}),
    });

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("Missing domain parameter");
  });

  it("returns 400 for invalid domain format", async () => {
    const request = createRequest(
      { domain: "-invalid" }, // Starts with hyphen
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("Domain cannot start or end with a hyphen");
  });

  it("returns 400 for reserved domain name", async () => {
    const request = createRequest(
      { domain: "localhost.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe('"localhost" is a reserved name');
  });

  it("returns error when domain already managed", async () => {
    mockSupabase.getDomainByName.mockResolvedValue({ id: "existing-123", domain: "music.online" });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain is already managed in this system");
    // Should NOT verify ownership
    expect(mockNamesilo.verifyDomainOwnership).not.toHaveBeenCalled();
  });

  it("returns error when domain not owned in NameSilo", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.verifyDomainOwnership.mockResolvedValue(false);

    const request = createRequest(
      { domain: "notowned.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found in your NameSilo account");
    // Should have verified ownership
    expect(mockNamesilo.verifyDomainOwnership).toHaveBeenCalledWith("notowned.online");
    expect(mockNamesilo.verifyDomainOwnership).toHaveBeenCalledTimes(1);
    // Should NOT insert domain
    expect(mockSupabase.insertDomain).not.toHaveBeenCalled();
  });

  it("adds domain successfully when ownership verified", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-456", domain: "music.online" });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("music.online");

    // Verify exact values passed to insertDomain
    expect(mockSupabase.insertDomain).toHaveBeenCalledWith({
      domain: "music.online",
      label: "music",
      tld: "online",
      cost_usd: 0, // Already owned, no purchase cost
      track_id: "",
      track_name: "Manual Addition",
      disabled: false,
      redirect_to: null,
      vercel_domain_added: false,
      vercel_verified: false,
      vercel_nameservers_set: false,
      verification_txt_host: null,
      verification_txt_value: null,
      verification_attempts: 0,
      last_error: null,
    });

    // Verify Vercel setup was started
    expect(mockVercel.addDomainToProject).toHaveBeenCalledWith("music.online");
  });

  it("adds default TLD when not provided", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-456", domain: "mymusic.online" });

    const request = createRequest(
      { domain: "mymusic" }, // No TLD
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("mymusic.online");

    // Verify ownership was checked with full domain
    expect(mockNamesilo.verifyDomainOwnership).toHaveBeenCalledWith("mymusic.online");
  });

  it("logs all steps of the process", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-456", domain: "music.online" });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    await POST(request);

    // Verify exact log messages in order
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "info",
      "Adding existing domain: music.online",
      { domain: "music.online" }
    );
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "info",
      "Verifying ownership of music.online...",
      { domain: "music.online" }
    );
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "success",
      "Ownership verified: music.online",
      { domain: "music.online" }
    );
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "success",
      "Domain added: music.online",
      expect.objectContaining({ domain: "music.online", id: "new-456" })
    );
  });

  it("logs warning when domain already managed", async () => {
    mockSupabase.getDomainByName.mockResolvedValue({ id: "existing-123", domain: "music.online" });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    await POST(request);

    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "warn",
      "Domain already managed: music.online",
      { domain: "music.online" }
    );
  });

  it("logs error when ownership verification fails", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.verifyDomainOwnership.mockResolvedValue(false);

    const request = createRequest(
      { domain: "notowned.online" },
      { Authorization: "Bearer test-secret" }
    );

    await POST(request);

    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "error",
      "Domain not found in NameSilo account: notowned.online",
      { domain: "notowned.online" }
    );
  });

  it("handles unexpected errors with 500 status", async () => {
    mockSupabase.getDomainByName.mockRejectedValue(new Error("Database connection failed"));

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Database connection failed");
  });

  it("handles Vercel setup failure gracefully", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-456", domain: "music.online" });
    mockVercel.addDomainToProject.mockRejectedValue(new Error("Vercel API error"));

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    // Should still return success - Vercel setup is async
    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("music.online");
  });

  // Edge case tests (Issue #115)
  describe("edge cases", () => {
    it("returns 400 for invalid JSON body", async () => {
      const request = new NextRequest(new URL("http://localhost/api/domains/add-existing"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-secret",
        },
        body: "{ invalid json }",
      });

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Invalid JSON in request body");
      expect(mockNamesilo.verifyDomainOwnership).not.toHaveBeenCalled();
    });

    it("normalizes uppercase domain to lowercase", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-456", domain: "music.online" });

      const request = createRequest(
        { domain: "MUSIC.ONLINE" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.domain).toBe("music.online");
      expect(mockNamesilo.verifyDomainOwnership).toHaveBeenCalledWith("music.online");
    });

    // Issue #156 edge cases - cover remaining branches
    it("handles non-Error exceptions with 'Unknown error' message", async () => {
      // Simulate non-Error exception (e.g., string thrown)
      mockSupabase.getDomainByName.mockRejectedValue("String error without message property");

      const request = createRequest(
        { domain: "music.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Unknown error");
    });

    it("extracts label and tld from full domain correctly", async () => {
      // When domain has a TLD, parseDomainInput extracts label and tld
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-456", domain: "mymusic.online" });

      const request = createRequest(
        { domain: "mymusic.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);

      // Verify insertDomain was called with correct label and tld extracted
      expect(mockSupabase.insertDomain).toHaveBeenCalledWith(
        expect.objectContaining({
          domain: "mymusic.online",
          label: "mymusic",
          tld: "online",
        })
      );
    });

    it("handles ownership verification timeout gracefully", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      // Simulate a timeout during ownership verification
      mockNamesilo.verifyDomainOwnership.mockRejectedValue(new Error("Request timeout"));

      const request = createRequest(
        { domain: "timeout.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Request timeout");
    });

    it("handles database insert failure after ownership verification", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.verifyDomainOwnership.mockResolvedValue(true);
      mockSupabase.insertDomain.mockRejectedValue(new Error("Unique constraint violation"));

      const request = createRequest(
        { domain: "duplicate.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Unique constraint violation");
      // Ownership was verified before failure
      expect(mockNamesilo.verifyDomainOwnership).toHaveBeenCalledWith("duplicate.online");
    });
  });
});
