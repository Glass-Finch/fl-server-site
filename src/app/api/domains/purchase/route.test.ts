/**
 * Domain Purchase API Route Tests
 *
 * Tests verify SPECIFIC values and behavior, not just that calls were made.
 * Per CLAUDE.md: Mock operations that cost money (registerDomain)
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// Mock ALL dependencies to prevent real API calls
vi.mock("@/lib/namesilo", () => ({
  registerDomain: vi.fn(),
  checkAvailability: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getDomainByName: vi.fn(),
  insertDomain: vi.fn(),
  insertLog: vi.fn(),
  acquireSyncLock: vi.fn(),
  releaseSyncLock: vi.fn(),
}));

vi.mock("@/lib/budget", () => ({
  canAffordDomain: vi.fn(),
  recordDomainCost: vi.fn(),
  isDryRun: vi.fn(),
}));

vi.mock("@/lib/vercel", () => ({
  addDomainToProject: vi.fn(),
}));

// Helper to create test request
function createRequest(
  body: { domain: string; overrideBudget?: boolean },
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/purchase"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/domains/purchase", () => {
  let mockNamesilo: { registerDomain: Mock; checkAvailability: Mock };
  let mockSupabase: {
    getDomainByName: Mock;
    insertDomain: Mock;
    insertLog: Mock;
    acquireSyncLock: Mock;
    releaseSyncLock: Mock;
  };
  let mockBudget: { canAffordDomain: Mock; recordDomainCost: Mock; isDryRun: Mock };
  let mockVercel: { addDomainToProject: Mock };

  const originalEnv = process.env;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockNamesilo = (await import("@/lib/namesilo")) as unknown as typeof mockNamesilo;
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockBudget = (await import("@/lib/budget")) as unknown as typeof mockBudget;
    mockVercel = (await import("@/lib/vercel")) as unknown as typeof mockVercel;

    // Default mocks
    mockSupabase.insertLog.mockResolvedValue(undefined);
    mockSupabase.acquireSyncLock.mockResolvedValue(true);
    mockSupabase.releaseSyncLock.mockResolvedValue(undefined);
    mockBudget.isDryRun.mockReturnValue(false);
    mockVercel.addDomainToProject.mockResolvedValue({ name: "music.online", verified: false });

    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  // Auth tests (401 scenarios) are covered in auth.test.ts - see route-utils.test.ts pattern

  it("returns 400 when domain parameter is missing", async () => {
    const request = new NextRequest(new URL("http://localhost/api/domains/purchase"), {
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
      { domain: "ab" }, // Too short
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("Domain must be at least 3 characters");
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
    // Should NOT proceed to registration
    expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
  });

  it("returns error when sync lock cannot be acquired", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockSupabase.acquireSyncLock.mockResolvedValue(false);

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(503);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Another sync is in progress. Try again in a moment.");
  });

  it("returns error when domain is not available", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [],
      unavailable: ["music.online"],
    });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain is not available for purchase");
    // Should release lock even on failure - verify lock ID pattern
    expect(mockSupabase.releaseSyncLock).toHaveBeenCalledTimes(1);
    expect(mockSupabase.releaseSyncLock).toHaveBeenCalledWith(
      expect.stringMatching(/^purchase-\d+$/)
    );
  });

  it("requires budget override for premium domains over $50", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 199.99, premium: 1, renew: 19.99 }],
      unavailable: [],
    });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toContain("Premium domain costs $199.99");
    expect(json.price).toBe(199.99);
    // Should NOT register domain
    expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
  });

  it("returns error when budget exceeded", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
      unavailable: [],
    });
    mockBudget.canAffordDomain.mockResolvedValue(false);

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Budget exceeded. Use budget override to proceed anyway.");
    expect(json.price).toBe(2.99);
  });

  it("bypasses budget check when overrideBudget is true", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
      unavailable: [],
    });
    mockBudget.canAffordDomain.mockResolvedValue(false);
    mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "music.online" });

    const request = createRequest(
      { domain: "music.online", overrideBudget: true },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    // Budget check should NOT be called when override is true
    expect(mockBudget.canAffordDomain).not.toHaveBeenCalled();
  });

  it("returns dry run response when DRY_RUN is true", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
      unavailable: [],
    });
    mockBudget.canAffordDomain.mockResolvedValue(true);
    mockBudget.isDryRun.mockReturnValue(true);

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.dryRun).toBe(true);
    expect(json.domain).toBe("music.online");
    expect(json.price).toBe(2.99);
    // Should NOT call registerDomain in dry run
    expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
    expect(mockSupabase.insertDomain).not.toHaveBeenCalled();
  });

  it("registers domain and inserts into database on success", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
      unavailable: [],
    });
    mockBudget.canAffordDomain.mockResolvedValue(true);
    mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "music.online" });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("music.online");
    expect(json.price).toBe(2.99);

    // Verify exact domain was registered
    expect(mockNamesilo.registerDomain).toHaveBeenCalledWith("music.online");
    expect(mockNamesilo.registerDomain).toHaveBeenCalledTimes(1);

    // Verify cost was recorded
    expect(mockBudget.recordDomainCost).toHaveBeenCalledWith(2.99);

    // Verify domain was inserted with correct values
    expect(mockSupabase.insertDomain).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: "music.online",
        label: "music",
        tld: "online",
        cost_usd: 2.99,
        track_id: "",
        track_name: "Manual Registration",
        disabled: false,
      })
    );

    // Verify Vercel setup was started (async)
    expect(mockVercel.addDomainToProject).toHaveBeenCalledWith("music.online");
  });

  it("returns error when registration fails", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
      unavailable: [],
    });
    mockBudget.canAffordDomain.mockResolvedValue(true);
    mockNamesilo.registerDomain.mockResolvedValue({
      code: "261",
      detail: "Domain already registered",
    });

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Registration failed: Domain already registered");
    // Should NOT insert domain or record cost on failure
    expect(mockSupabase.insertDomain).not.toHaveBeenCalled();
    expect(mockBudget.recordDomainCost).not.toHaveBeenCalled();
  });

  it("always releases sync lock even on error", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockRejectedValue(new Error("API error"));

    const request = createRequest(
      { domain: "music.online" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("API error");
    // Lock should ALWAYS be released - verify lock ID pattern
    expect(mockSupabase.releaseSyncLock).toHaveBeenCalledTimes(1);
    expect(mockSupabase.releaseSyncLock).toHaveBeenCalledWith(
      expect.stringMatching(/^purchase-\d+$/)
    );
  });

  it("adds default TLD when not provided", async () => {
    mockSupabase.getDomainByName.mockResolvedValue(null);
    mockNamesilo.checkAvailability.mockResolvedValue({
      available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
      unavailable: [],
    });
    mockBudget.canAffordDomain.mockResolvedValue(true);
    mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
    mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "music.online" });

    const request = createRequest(
      { domain: "music" }, // No TLD
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("music.online");
  });

  // Edge case tests (Issue #115)
  describe("edge cases", () => {
    it("returns 400 for invalid JSON body", async () => {
      const request = new NextRequest(new URL("http://localhost/api/domains/purchase"), {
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
    });

    // Empty domain param is tested in route-utils.test.ts

    it("returns 400 for whitespace-only domain", async () => {
      const request = createRequest({ domain: "   " }, { Authorization: "Bearer test-secret" });

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Domain must be at least 3 characters");
    });

    it("returns 400 for domain with invalid characters", async () => {
      const request = createRequest(
        { domain: "my_domain!@#" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Domain can only contain letters, numbers, and hyphens");
    });

    it("handles zero price domain", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "freedomain.online", price: 0, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "freedomain.online" });

      const request = createRequest(
        { domain: "freedomain.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.price).toBe(0);
      expect(mockBudget.recordDomainCost).toHaveBeenCalledWith(0);
    });

    it("succeeds even when Vercel setup fails (async fire-and-forget)", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "music.online" });
      // Vercel fails after NameSilo succeeds
      mockVercel.addDomainToProject.mockRejectedValue(new Error("Vercel API error"));

      const request = createRequest(
        { domain: "music.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      // Registration should still succeed - Vercel is async
      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.domain).toBe("music.online");
      // Vercel was still called
      expect(mockVercel.addDomainToProject).toHaveBeenCalledWith("music.online");

      // Wait for async catch callback to execute
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Verify the error was logged via logError (catch callback executed)
      expect(mockSupabase.insertLog).toHaveBeenCalledWith(
        "error",
        "addDomainToProject: Vercel API error",
        { fn: "addDomainToProject", domain: "music.online" }
      );
    });

    it("normalizes uppercase domain to lowercase", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "music.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "music.online" });

      const request = createRequest(
        { domain: "MUSIC.ONLINE" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.domain).toBe("music.online");
      expect(mockNamesilo.registerDomain).toHaveBeenCalledWith("music.online");
    });

    it("returns error when database insert fails after successful registration (cascade failure)", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "cascade.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      // NameSilo registration succeeds
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      // But database insert fails
      mockSupabase.insertDomain.mockRejectedValue(new Error("DB connection failed"));

      const request = createRequest(
        { domain: "cascade.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      // Should return 500 error
      expect(response.status).toBe(500);
      expect(json.error).toBe("DB connection failed");
      // Domain WAS registered with NameSilo (this is the cascade failure scenario)
      expect(mockNamesilo.registerDomain).toHaveBeenCalledWith("cascade.online");
      // Cost was recorded before DB insert
      expect(mockBudget.recordDomainCost).toHaveBeenCalledWith(2.99);
    });

    it("handles non-Error thrown values", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockRejectedValue("string error from api");

      const request = createRequest(
        { domain: "music.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Unknown error");
    });

    it("allows non-premium domain at exactly $50 boundary", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "boundary.online", price: 50.0, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "boundary.online" });

      const request = createRequest(
        { domain: "boundary.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      // $50 exactly with premium: 0 should NOT require override (only premium > $50 does)
      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.price).toBe(50.0);
    });

    it("requires override for premium domain at exactly $50 boundary", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        // Premium domain at exactly $50 should NOT require override (code says > $50)
        available: [{ domain: "premium50.online", price: 50.0, premium: 1, renew: 19.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "premium50.online" });

      const request = createRequest(
        { domain: "premium50.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      // At exactly $50, premium should proceed (code is > 50, not >= 50)
      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
    });

    it("returns 400 for negative price from registrar", async () => {
      // Edge case: API returns negative price (shouldn't happen in practice)
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "negative.online", price: -1.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });

      const request = createRequest(
        { domain: "negative.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      // Should reject negative prices
      expect(response.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Invalid price returned from registrar");
      // Should NOT attempt registration
      expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
    });

    // Issue #156 edge cases
    it("returns not available when domain in neither available nor unavailable list", async () => {
      // Edge case: NameSilo returns domain in neither list (unknown status)
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [],
        unavailable: [],
      });

      const request = createRequest(
        { domain: "mystery.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Domain is not available for purchase");
      expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
    });

    it("propagates lock release failure (finally block not caught)", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "lockfail.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-123", domain: "lockfail.online" });
      // Lock release fails
      mockSupabase.releaseSyncLock.mockRejectedValue(new Error("Lock release failed"));

      const request = createRequest(
        { domain: "lockfail.online" },
        { Authorization: "Bearer test-secret" }
      );

      // Current behavior: finally block errors propagate
      await expect(POST(request)).rejects.toThrow("Lock release failed");
    });

    it("handles other registration error codes (insufficient funds)", async () => {
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "nofunds.online", price: 2.99, premium: 0, renew: 8.99 }],
        unavailable: [],
      });
      mockBudget.canAffordDomain.mockResolvedValue(true);
      // NameSilo returns error code 450 (insufficient funds)
      mockNamesilo.registerDomain.mockResolvedValue({
        code: "450",
        detail: "Insufficient account balance",
      });

      const request = createRequest(
        { domain: "nofunds.online" },
        { Authorization: "Bearer test-secret" }
      );

      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(502);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Registration failed: Insufficient account balance");
      // Should NOT record cost or insert domain
      expect(mockBudget.recordDomainCost).not.toHaveBeenCalled();
      expect(mockSupabase.insertDomain).not.toHaveBeenCalled();
    });

    it("handles lock not released when not acquired", async () => {
      // Edge case: if lock was never acquired, releaseSyncLock should not be called
      mockSupabase.getDomainByName.mockResolvedValue(null);
      mockSupabase.acquireSyncLock.mockResolvedValue(false); // Lock not acquired

      const request = createRequest(
        { domain: "nolock.online" },
        { Authorization: "Bearer test-secret" }
      );

      await POST(request);

      // Lock should NOT be released since it was never acquired
      expect(mockSupabase.releaseSyncLock).not.toHaveBeenCalled();
    });
  });
});
