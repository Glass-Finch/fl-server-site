/**
 * Refresh Route Integration Tests
 *
 * Per CLAUDE.md: Real reads, mock only writes
 * - Real: getDomainByName, getDomainStatus, getDnsRecords
 * - Mock: updateDomain, insertLog, verifyDomain
 *
 * CREDENTIALS REQUIRED: These tests FAIL if credentials are missing.
 * See .env.example for required variables.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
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

describe("Refresh Route Integration", () => {
  const originalEnv = process.env;

  beforeAll(() => {
    if (!process.env.SUPABASE_URL) {
      throw new Error("SUPABASE_URL is required for integration tests. Add it to .env.local");
    }
    if (process.env.SUPABASE_URL.includes("test.supabase.co")) {
      throw new Error("SUPABASE_URL cannot be a test placeholder. Use a real URL in .env.local");
    }
    if (!process.env.VERCEL_TOKEN) {
      throw new Error("VERCEL_TOKEN is required for integration tests. Add it to .env.local");
    }
    if (process.env.VERCEL_TOKEN.startsWith("test-")) {
      throw new Error("VERCEL_TOKEN cannot be a test placeholder. Use a real token in .env.local");
    }
    if (!process.env.NAMESILO_API_KEY) {
      throw new Error("NAMESILO_API_KEY is required for integration tests. Add it to .env.local");
    }
    if (process.env.NAMESILO_API_KEY.startsWith("test-")) {
      throw new Error(
        "NAMESILO_API_KEY cannot be a test placeholder. Use a real API key in .env.local"
      );
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(async () => {
    process.env = originalEnv;
    // Rate limit protection: Add delay between tests
    await new Promise((resolve) => setTimeout(resolve, 2000));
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
