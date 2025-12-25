/**
 * Domain Refresh API Route Tests
 *
 * Tests verify SPECIFIC values and behavior, not just that calls were made.
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  getDomainByName: vi.fn(),
  updateDomain: vi.fn(),
  insertLog: vi.fn(),
}));

vi.mock("@/lib/namesilo", () => ({
  getDnsRecords: vi.fn(),
  verifyDomainOwnership: vi.fn(),
  setVercelARecord: vi.fn(),
}));

vi.mock("@/lib/namecheap", () => ({
  getDnsRecords: vi.fn(),
  verifyDomainOwnership: vi.fn(),
  setVercelARecord: vi.fn(),
}));

vi.mock("@/lib/vercel", () => ({
  getDomainStatus: vi.fn(),
  verifyDomain: vi.fn(),
}));

// Helper to create test request
function createRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/music.online/refresh"), {
    method: "POST",
    headers,
  });
}

describe("POST /api/domains/[domain]/refresh", () => {
  let mockSupabase: { getDomainByName: Mock; updateDomain: Mock; insertLog: Mock };
  let mockNamesilo: { getDnsRecords: Mock };
  let mockVercel: { getDomainStatus: Mock; verifyDomain: Mock };

  const originalEnv = process.env;

  // Sample domain record from database
  const mockDbDomain = {
    id: "domain-456",
    domain: "music.online",
    registrar: "namesilo",
    vercel_domain_added: true,
    vercel_verified: false,
    verification_attempts: 2,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockNamesilo = (await import("@/lib/namesilo")) as unknown as typeof mockNamesilo;
    mockVercel = (await import("@/lib/vercel")) as unknown as typeof mockVercel;
    mockSupabase.insertLog.mockResolvedValue(undefined);
    mockSupabase.updateDomain.mockResolvedValue(undefined);
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  // Auth tests (401 scenarios) are covered in auth.test.ts - see route-utils.test.ts pattern

  it("returns error when domain not found in database", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, {
      params: Promise.resolve({ domain: "notfound.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found in system");
    expect(mockSupabase.getDomainByName).toHaveBeenCalledWith("notfound.online");
    // Should NOT call updateDomain when domain not found
    expect(mockSupabase.updateDomain).not.toHaveBeenCalled();
  });

  it("returns verified status when domain is already verified on Vercel", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("music.online");
    expect(json.status.vercelAdded).toBe(true);
    expect(json.status.vercelVerified).toBe(true);
    expect(json.status.aRecordCorrect).toBe(true);
    expect(json.status.currentARecord).toBe("76.76.21.21");

    // Should NOT call verifyDomain when already verified
    expect(mockVercel.verifyDomain).not.toHaveBeenCalled();
  });

  it("attempts verification when domain is not verified on Vercel", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: false, name: "music.online" });
    mockVercel.verifyDomain.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.vercelVerified).toBe(true);

    // Should call verifyDomain when not verified
    expect(mockVercel.verifyDomain).toHaveBeenCalledWith("music.online");
    expect(mockVercel.verifyDomain).toHaveBeenCalledTimes(1);
  });

  it("updates database with new verification status", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    await POST(request, { params: Promise.resolve({ domain: "music.online" }) });

    // Verify updateDomain is called with domain NAME (not id)
    expect(mockSupabase.updateDomain).toHaveBeenCalledWith("music.online", {
      vercel_domain_added: true,
      vercel_verified: true,
      verification_attempts: 3, // Should increment from 2 to 3
      last_error: null,
    });
    expect(mockSupabase.updateDomain).toHaveBeenCalledTimes(1);
  });

  it("returns incorrect A record when pointing to wrong IP", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "music.online", value: "1.2.3.4", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.aRecordCorrect).toBe(false);
    expect(json.status.currentARecord).toBe("1.2.3.4");
  });

  it("returns missing A record when no A record exists", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "TXT", host: "music.online", value: "some-txt", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.aRecordCorrect).toBe(false);
    expect(json.status.currentARecord).toBeUndefined();
  });

  it("continues when Vercel API fails", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockRejectedValue(new Error("Vercel API timeout"));
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    // Should still succeed with database values
    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.vercelAdded).toBe(true); // From database
    expect(json.status.vercelVerified).toBe(false); // From database
    expect(json.status.aRecordCorrect).toBe(true);
  });

  it("continues when DNS API fails", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockRejectedValue(new Error("NameSilo API timeout"));

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    // Should still succeed without DNS info
    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.aRecordCorrect).toBe(false);
    expect(json.status.currentARecord).toBeUndefined();
  });

  it("handles domain not added to Vercel yet", async () => {
    mockSupabase.getDomainByName.mockResolvedValue({
      ...mockDbDomain,
      vercel_domain_added: false,
    });
    mockVercel.getDomainStatus.mockResolvedValue(null); // Not found on Vercel
    mockNamesilo.getDnsRecords.mockResolvedValue([]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.vercelAdded).toBe(false);
    expect(json.status.vercelVerified).toBe(false);
  });

  it("logs correct messages during refresh", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    await POST(request, { params: Promise.resolve({ domain: "music.online" }) });

    expect(mockSupabase.insertLog).toHaveBeenCalledWith("info", "Refresh requested: music.online", {
      domain: "music.online",
    });
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "success",
      expect.stringContaining("Refresh complete: music.online"),
      expect.objectContaining({
        domain: "music.online",
        vercelAdded: true,
        vercelVerified: true,
        aRecordCorrect: true,
      })
    );
  });

  it("handles unexpected errors with 500 status", async () => {
    mockSupabase.getDomainByName.mockRejectedValue(new Error("Database connection failed"));

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Database connection failed");
  });

  it("handles non-Error thrown values", async () => {
    mockSupabase.getDomainByName.mockRejectedValue("string error");

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Unknown error");
  });

  it("matches A record with empty host (root domain)", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
    // Empty host represents root domain in some DNS systems
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "", value: "76.76.21.21", ttl: 3600 },
    ]);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.status.aRecordCorrect).toBe(true);
    expect(json.status.currentARecord).toBe("76.76.21.21");
  });

  // Namecheap registrar tests (Issue #194)
  describe("namecheap registrar", () => {
    let mockNamecheap: { getDnsRecords: Mock };

    const mockNamecheapDomain = {
      ...mockDbDomain,
      registrar: "namecheap",
    };

    beforeEach(async () => {
      mockNamecheap = (await import("@/lib/namecheap")) as unknown as typeof mockNamecheap;
    });

    it("uses Namecheap client for Namecheap domains", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(mockNamecheapDomain);
      mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
      mockNamecheap.getDnsRecords.mockResolvedValue([
        { hostId: "host-1", name: "@", type: "A", address: "76.76.21.21", ttl: 1800 },
      ]);

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.status.aRecordCorrect).toBe(true);

      // Verify Namecheap was called, NOT NameSilo
      expect(mockNamecheap.getDnsRecords).toHaveBeenCalledWith("music.online");
      expect(mockNamecheap.getDnsRecords).toHaveBeenCalledTimes(1);
      expect(mockNamesilo.getDnsRecords).toHaveBeenCalledTimes(0);
    });

    it("handles Namecheap A record with @ host", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(mockNamecheapDomain);
      mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
      // Namecheap uses "@" for root domain
      mockNamecheap.getDnsRecords.mockResolvedValue([
        { hostId: "host-1", name: "@", type: "A", address: "76.76.21.21", ttl: 1800 },
      ]);

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.status.aRecordCorrect).toBe(true);
      expect(json.status.currentARecord).toBe("76.76.21.21");
    });
  });

  // Backward compatibility: null registrar defaults to namesilo
  describe("null registrar fallback", () => {
    it("defaults to namesilo when registrar is null in database", async () => {
      // Domain with null registrar (legacy data before registrar column was added)
      const domainWithNullRegistrar = {
        ...mockDbDomain,
        registrar: null,
      };
      mockSupabase.getDomainByName.mockResolvedValue(domainWithNullRegistrar);
      mockVercel.getDomainStatus.mockResolvedValue({ verified: true, name: "music.online" });
      mockNamesilo.getDnsRecords.mockResolvedValue([
        { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
      ]);

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await POST(request, { params: Promise.resolve({ domain: "music.online" }) });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      // Should use NameSilo client (not Namecheap)
      expect(mockNamesilo.getDnsRecords).toHaveBeenCalledWith("music.online");
      expect(mockNamesilo.getDnsRecords).toHaveBeenCalledTimes(1);
    });
  });

  // Domain param normalization (empty, whitespace, uppercase) is tested in route-utils.test.ts
});
