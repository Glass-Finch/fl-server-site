/**
 * Refresh Route Integration Tests
 *
 * Per CLAUDE.md: Real reads, mock only writes
 * - Real: getDomainByName, getDomainStatus, getDnsRecords
 * - Mock: updateDomain, insertLog, verifyDomain
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// Mock only Supabase WRITES (keep reads real)
vi.mock("@/lib/supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase")>();
  return {
    ...actual,
    // Keep getDomainByName REAL (SELECT)
    // Mock writes
    updateDomain: vi.fn().mockResolvedValue(undefined),
    insertLog: vi.fn().mockResolvedValue(undefined),
  };
});

// Mock only Vercel WRITES (keep reads real)
vi.mock("@/lib/vercel", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/vercel")>();
  return {
    ...actual,
    // Keep getDomainStatus REAL (read)
    // Mock verifyDomain (write/mutation)
    verifyDomain: vi.fn().mockResolvedValue({ verified: true }),
  };
});

// NameSilo: getDnsRecords is a read, keep it REAL
// No mocking needed for namesilo

// Skip in CI (uses dummy credentials) or if no real credentials
const isCI = !!process.env.CI;
const hasRealCredentials =
  !!process.env.SUPABASE_URL &&
  !process.env.SUPABASE_URL.includes("test.supabase.co") &&
  !!process.env.VERCEL_TOKEN &&
  !process.env.VERCEL_TOKEN.startsWith("test-") &&
  !!process.env.NAMESILO_API_KEY &&
  !process.env.NAMESILO_API_KEY.startsWith("test-");
const shouldRun = hasRealCredentials && !isCI;

describe.skipIf(!shouldRun)("Refresh Route Integration", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns not found for non-existent domain (real DB query)", async () => {
    const request = new NextRequest(
      new URL("http://localhost/api/domains/nonexistent-domain-12345.online/refresh"),
      { method: "POST", headers: { Authorization: "Bearer test-secret" } }
    );

    const response = await POST(request, {
      params: Promise.resolve({ domain: "nonexistent-domain-12345.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found in system");
  });

  it("calls real APIs and passes domain name to updateDomain", async () => {
    // Import after mocking to get mocked version
    const { updateDomain } = await import("@/lib/supabase");
    const { getAllDomains } = await import("@/lib/supabase");

    // Get a real domain from the database
    const domains = await getAllDomains();
    if (domains.length === 0) {
      expect.fail("No domains in database - cannot run integration test");
    }

    const testDomain = domains[0].domain;
    const request = new NextRequest(new URL(`http://localhost/api/domains/${testDomain}/refresh`), {
      method: "POST",
      headers: { Authorization: "Bearer test-secret" },
    });

    const response = await POST(request, {
      params: Promise.resolve({ domain: testDomain }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);

    // CRITICAL: Verify updateDomain was called with domain NAME (not UUID)
    expect(updateDomain).toHaveBeenCalledWith(
      testDomain, // domain NAME like "example.online", NOT a UUID
      expect.objectContaining({
        vercel_domain_added: expect.any(Boolean),
        vercel_verified: expect.any(Boolean),
        verification_attempts: expect.any(Number),
        last_error: null,
      })
    );
  });
});
