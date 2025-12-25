/**
 * Domain DNS Details API Route Tests
 *
 * Tests verify SPECIFIC values and behavior, not just that calls were made.
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  getDomainByName: vi.fn(),
  insertLog: vi.fn(),
}));

vi.mock("@/lib/namesilo", () => ({
  getDnsRecords: vi.fn(),
  getDomainInfo: vi.fn(),
  verifyDomainOwnership: vi.fn(),
  setVercelARecord: vi.fn(),
}));

vi.mock("@/lib/namecheap", () => ({
  getDnsRecords: vi.fn(),
  verifyDomainOwnership: vi.fn(),
  setVercelARecord: vi.fn(),
}));

// Helper to create test request
function createRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/music.online/dns"), {
    method: "GET",
    headers,
  });
}

describe("GET /api/domains/[domain]/dns", () => {
  let mockSupabase: { getDomainByName: Mock; insertLog: Mock };
  let mockNamesilo: { getDnsRecords: Mock; getDomainInfo: Mock };

  const originalEnv = process.env;

  // Sample domain record from database
  const mockDbDomain = {
    id: "domain-123",
    domain: "music.online",
    registrar: "namesilo",
    verification_txt_host: "_vercel.music.online",
    verification_txt_value: "vc-domain-verify=abc123",
    vercel_verified: true,
    vercel_domain_added: true,
    vercel_nameservers_set: false,
    verification_attempts: 3,
  };

  // Sample DNS records
  const mockDnsRecords = [
    { record_id: "rec-1", type: "A", host: "music.online", value: "76.76.21.21", ttl: 3600 },
    {
      record_id: "rec-2",
      type: "TXT",
      host: "_vercel.music.online",
      value: "vc-domain-verify=abc123",
      ttl: 3600,
    },
  ];

  // Sample NameSilo domain info
  const mockNamesiloInfo = {
    domain: "music.online",
    created: "2024-01-15",
    expires: "2025-01-15",
    status: "Active",
    locked: false,
    auto_renew: true,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockNamesilo = (await import("@/lib/namesilo")) as unknown as typeof mockNamesilo;
    mockSupabase.insertLog.mockResolvedValue(undefined);
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  // Auth tests (401 scenarios) are covered in auth.test.ts - see route-utils.test.ts pattern

  it("returns error when domain not found in database", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "notfound.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found in system");
    // Verify the exact domain was queried
    expect(mockSupabase.getDomainByName).toHaveBeenCalledWith("notfound.online");
    expect(mockSupabase.getDomainByName).toHaveBeenCalledTimes(1);
  });

  it("returns complete DNS details with all fields populated", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockNamesilo.getDnsRecords.mockResolvedValue(mockDnsRecords);
    mockNamesilo.getDomainInfo.mockResolvedValue(mockNamesiloInfo);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("music.online");
    expect(json.registrar).toBe("namesilo");

    // Verify exact DNS records returned (registrar abstraction normalizes field names)
    expect(json.records).toHaveLength(2);
    expect(json.records[0].type).toBe("A");
    expect(json.records[0].address).toBe("76.76.21.21");
    expect(json.records[1].type).toBe("TXT");

    // Verify verification details match database values exactly
    expect(json.verification.txtHost).toBe("_vercel.music.online");
    expect(json.verification.txtValue).toBe("vc-domain-verify=abc123");
    expect(json.verification.verified).toBe(true);
    expect(json.verification.attempts).toBe(3);

    // Verify Vercel status
    expect(json.vercel.added).toBe(true);
    expect(json.vercel.verified).toBe(true);
    expect(json.vercel.nameserversSet).toBe(false);

    // Verify registrar info (only for namesilo)
    expect(json.registrarInfo.created).toBe("2024-01-15");
    expect(json.registrarInfo.expires).toBe("2025-01-15");
    expect(json.registrarInfo.status).toBe("Active");
    expect(json.registrarInfo.locked).toBe(false);
    expect(json.registrarInfo.autoRenew).toBe(true);

    // Verify expected A record constant
    expect(json.expectedARecord).toBe("76.76.21.21");
  });

  it("continues gracefully when DNS records fetch fails", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockNamesilo.getDnsRecords.mockRejectedValue(new Error("NameSilo API timeout"));
    mockNamesilo.getDomainInfo.mockResolvedValue(mockNamesiloInfo);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    // Should still succeed with empty records
    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.records).toEqual([]);
    // Registrar info should still be present
    expect(json.registrarInfo.status).toBe("Active");
  });

  it("continues gracefully when domain info fetch fails", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockNamesilo.getDnsRecords.mockResolvedValue(mockDnsRecords);
    mockNamesilo.getDomainInfo.mockRejectedValue(new Error("NameSilo API timeout"));

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    // Should still succeed without registrar info
    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.records).toHaveLength(2);
    expect(json.registrarInfo).toBeUndefined();
  });

  it("returns null verification fields when not set in database", async () => {
    const domainWithNullVerification = {
      ...mockDbDomain,
      verification_txt_host: null,
      verification_txt_value: null,
      vercel_verified: false,
      verification_attempts: 0,
    };
    mockSupabase.getDomainByName.mockResolvedValue(domainWithNullVerification);
    mockNamesilo.getDnsRecords.mockResolvedValue([]);
    mockNamesilo.getDomainInfo.mockResolvedValue(null);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.verification.txtHost).toBeNull();
    expect(json.verification.txtValue).toBeNull();
    expect(json.verification.verified).toBe(false);
    expect(json.verification.attempts).toBe(0);
  });

  it("logs info and success messages with correct domain", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    mockNamesilo.getDnsRecords.mockResolvedValue(mockDnsRecords);
    mockNamesilo.getDomainInfo.mockResolvedValue(mockNamesiloInfo);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    await GET(request, { params: Promise.resolve({ domain: "music.online" }) });

    // Verify exact log messages
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "info",
      "Fetching DNS details: music.online",
      { domain: "music.online" }
    );
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "success",
      "DNS details fetched: music.online",
      expect.objectContaining({
        domain: "music.online",
        recordCount: 2,
        hasCorrectARecord: true,
      })
    );
  });

  it("handles unexpected errors with 500 status", async () => {
    mockSupabase.getDomainByName.mockRejectedValue(new Error("Database connection failed"));

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Database connection failed");
  });

  it("handles non-Error thrown values", async () => {
    mockSupabase.getDomainByName.mockRejectedValue("string error");

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Unknown error");
  });

  it("matches A record with empty host (root domain)", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(mockDbDomain);
    // Empty host represents root domain in some DNS systems
    mockNamesilo.getDnsRecords.mockResolvedValue([
      { record_id: "rec-1", type: "A", host: "", value: "76.76.21.21", ttl: 3600 },
    ]);
    mockNamesilo.getDomainInfo.mockResolvedValue(null);

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.records).toHaveLength(1);
    expect(json.records[0].name).toBe("");
    expect(json.records[0].address).toBe("76.76.21.21");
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
      mockNamecheap.getDnsRecords.mockResolvedValue([
        { hostId: "host-1", name: "@", type: "A", address: "76.76.21.21", ttl: 1800 },
      ]);

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.registrar).toBe("namecheap");

      // Verify Namecheap was called, NOT NameSilo
      expect(mockNamecheap.getDnsRecords).toHaveBeenCalledWith("music.online");
      expect(mockNamecheap.getDnsRecords).toHaveBeenCalledTimes(1);
      expect(mockNamesilo.getDnsRecords).toHaveBeenCalledTimes(0);
    });

    it("does not include registrarInfo for Namecheap domains", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(mockNamecheapDomain);
      mockNamecheap.getDnsRecords.mockResolvedValue([]);

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      // registrarInfo is only available for NameSilo
      expect(json.registrarInfo).toBeUndefined();
      // getDomainInfo should NOT be called for Namecheap
      expect(mockNamesilo.getDomainInfo).toHaveBeenCalledTimes(0);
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
      mockNamesilo.getDnsRecords.mockResolvedValue(mockDnsRecords);
      mockNamesilo.getDomainInfo.mockResolvedValue(mockNamesiloInfo);

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await GET(request, { params: Promise.resolve({ domain: "music.online" }) });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      // Should use NameSilo client (not Namecheap)
      expect(mockNamesilo.getDnsRecords).toHaveBeenCalledWith("music.online");
      expect(mockNamesilo.getDomainInfo).toHaveBeenCalledWith("music.online");
    });
  });

  // Domain param normalization (empty, whitespace, uppercase) is tested in route-utils.test.ts
});
