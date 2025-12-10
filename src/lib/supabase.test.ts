/**
 * Supabase Client Unit Tests
 *
 * Tests database operations with mocked Supabase client.
 * Focuses on:
 * - Sync lock mechanism (critical for preventing double registration)
 * - Domain operations
 * - Daily spend tracking
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { createDomainFixture } from "@/test/helpers";

// Track all method calls for verification
interface MethodCall {
  method: string;
  args: unknown[];
}

// Create mock Supabase client with fluent API support AND argument tracking
const createMockSupabaseClient = () => {
  // Queue of responses to return
  const responseQueue: Array<{ data: unknown; error: unknown }> = [];

  // Track all method calls per from() chain for verification
  const methodCalls: MethodCall[] = [];

  // Create a chainable/thenable mock object
  const createChainableMock = () => {
    const chainable: Record<string, unknown> & { then?: unknown } = {};
    const methods = ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'lt', 'single', 'order'];

    methods.forEach(method => {
      chainable[method] = vi.fn().mockImplementation((...args: unknown[]) => {
        // Track this call for later verification
        methodCalls.push({ method, args });
        return chainable;
      });
    });

    // Make the object thenable (awaitable)
    chainable.then = (resolve: (value: unknown) => void) => {
      const response = responseQueue.shift() || { data: null, error: null };
      resolve(response);
    };

    return chainable;
  };

  // Create a fresh chainable for each from() call
  const mockFrom = vi.fn().mockImplementation(() => createChainableMock());

  return {
    from: mockFrom,
    // Helper to queue next response
    setNextResponse: (data: unknown, error: unknown = null) => {
      responseQueue.push({ data, error });
    },
    // Get all tracked method calls for verification
    getMethodCalls: () => methodCalls,
    // Clear tracked calls (call in beforeEach)
    clearMethodCalls: () => {
      methodCalls.length = 0;
    },
  };
};

// Mock the Supabase module
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(),
}));

describe("supabase", () => {
  let mockClient: ReturnType<typeof createMockSupabaseClient>;
  let createClientMock: Mock;

  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");

    // Reset modules to clear singleton
    vi.resetModules();

    // Get the mocked createClient
    const supabaseModule = await import("@supabase/supabase-js");
    createClientMock = supabaseModule.createClient as Mock;

    // Create fresh mock client
    mockClient = createMockSupabaseClient();
    createClientMock.mockReturnValue(mockClient);
  });

  afterEach(() => {
    vi.clearAllMocks();
    mockClient.clearMethodCalls();
  });

  describe("getSupabaseClient", () => {
    it("creates client with correct credentials", async () => {
      const { getSupabaseClient } = await import("./supabase");

      getSupabaseClient();

      expect(createClientMock).toHaveBeenCalledWith(
        "https://test.supabase.co",
        "test-service-role-key"
      );
    });

    it("returns singleton instance", async () => {
      const { getSupabaseClient } = await import("./supabase");

      const client1 = getSupabaseClient();
      const client2 = getSupabaseClient();

      expect(client1).toBe(client2);
      expect(createClientMock).toHaveBeenCalledTimes(1);
    });

    it("throws when SUPABASE_URL is missing", async () => {
      vi.stubEnv("SUPABASE_URL", "");
      vi.resetModules();

      const { getSupabaseClient } = await import("./supabase");

      expect(() => getSupabaseClient()).toThrow(
        "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"
      );
    });

    it("throws when SUPABASE_SERVICE_ROLE_KEY is missing", async () => {
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
      vi.resetModules();

      const { getSupabaseClient } = await import("./supabase");

      expect(() => getSupabaseClient()).toThrow(
        "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"
      );
    });
  });

  describe("acquireSyncLock", () => {
    it("acquires lock when none exists", async () => {
      const { acquireSyncLock } = await import("./supabase");

      // No existing lock, then upsert succeeds
      mockClient.setNextResponse(null, null);
      mockClient.setNextResponse(null, null);

      const result = await acquireSyncLock("test-lock-id");

      expect(result).toBe(true);
    });

    it("acquires lock when existing lock is expired", async () => {
      const { acquireSyncLock } = await import("./supabase");

      // Existing lock from 10 minutes ago (expired - timeout is 5 min)
      const expiredTime = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      mockClient.setNextResponse({
        id: "sync",
        locked_at: expiredTime,
        locked_by: "old-lock-id",
      }, null);
      mockClient.setNextResponse(null, null);

      const result = await acquireSyncLock("new-lock-id");

      expect(result).toBe(true);
    });

    it("rejects when lock is held and not expired", async () => {
      const { acquireSyncLock } = await import("./supabase");

      // Existing lock from 1 minute ago (not expired)
      const recentTime = new Date(Date.now() - 1 * 60 * 1000).toISOString();
      mockClient.setNextResponse({
        id: "sync",
        locked_at: recentTime,
        locked_by: "existing-lock-id",
      }, null);

      const result = await acquireSyncLock("new-lock-id");

      expect(result).toBe(false);
    });

    it("rejects when upsert fails", async () => {
      const { acquireSyncLock } = await import("./supabase");

      // No existing lock
      mockClient.setNextResponse(null, null);
      // Upsert fails
      mockClient.setNextResponse(null, { message: "Database error" });

      const result = await acquireSyncLock("test-lock-id");

      expect(result).toBe(false);
    });

    it("uses correct table and lock ID", async () => {
      const { acquireSyncLock } = await import("./supabase");

      mockClient.setNextResponse(null, null);
      mockClient.setNextResponse(null, null);

      await acquireSyncLock("my-lock-123");

      // Check that 'sync_locks' table is queried
      expect(mockClient.from).toHaveBeenCalledWith("sync_locks");
    });
  });

  describe("releaseSyncLock", () => {
    it("releases lock with correct update parameters", async () => {
      const { releaseSyncLock } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await releaseSyncLock("test-lock-id");

      // Verify the correct table was queried
      expect(mockClient.from).toHaveBeenCalledWith("sync_locks");

      // Verify update() was called with { locked_at: null, locked_by: null }
      const calls = mockClient.getMethodCalls();
      const updateCall = calls.find(c => c.method === "update");
      expect(updateCall).toBeDefined();
      expect(updateCall?.args[0]).toEqual({
        locked_at: null,
        locked_by: null,
      });

      // Verify .eq() constraints were applied (id = "sync" AND locked_by = lockId)
      const eqCalls = calls.filter(c => c.method === "eq");
      expect(eqCalls.length).toBeGreaterThanOrEqual(2);
      expect(eqCalls.some(c => c.args[0] === "id" && c.args[1] === "sync")).toBe(true);
      expect(eqCalls.some(c => c.args[0] === "locked_by" && c.args[1] === "test-lock-id")).toBe(true);
    });

    it("only releases lock owned by the same lock ID", async () => {
      const { releaseSyncLock } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await releaseSyncLock("my-unique-lock-id");

      // Critical: verify the eq constraint uses the correct lockId
      const calls = mockClient.getMethodCalls();
      const eqCalls = calls.filter(c => c.method === "eq");
      const lockedByConstraint = eqCalls.find(c => c.args[0] === "locked_by");
      expect(lockedByConstraint?.args[1]).toBe("my-unique-lock-id");
    });

    it("handles errors gracefully", async () => {
      const { releaseSyncLock } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      // Should not throw
      await releaseSyncLock("test-lock-id");
    });
  });

  describe("getDomainByTrackId", () => {
    it("returns domain when found", async () => {
      const { getDomainByTrackId } = await import("./supabase");

      const mockDomain = {
        id: "123",
        domain: "test.online",
        track_id: "spotify:track:abc",
      };
      mockClient.setNextResponse(mockDomain, null);

      const result = await getDomainByTrackId("spotify:track:abc");

      expect(result).toEqual(mockDomain);
    });

    it("returns null when not found (PGRST116)", async () => {
      const { getDomainByTrackId } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "PGRST116" });

      const result = await getDomainByTrackId("nonexistent");

      expect(result).toBeNull();
    });

    it("throws on other errors", async () => {
      const { getDomainByTrackId } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "42P01", message: "Table not found" });

      await expect(getDomainByTrackId("test")).rejects.toMatchObject({
        code: "42P01",
      });
    });
  });

  describe("getAllProcessedTrackIds", () => {
    it("returns Set of track IDs", async () => {
      const { getAllProcessedTrackIds } = await import("./supabase");

      mockClient.setNextResponse([
        { track_id: "track1" },
        { track_id: "track2" },
        { track_id: "track3" },
      ], null);

      const result = await getAllProcessedTrackIds();

      expect(result).toBeInstanceOf(Set);
      expect(result.has("track1")).toBe(true);
      expect(result.has("track2")).toBe(true);
      expect(result.has("track3")).toBe(true);
      expect(result.size).toBe(3);
    });

    it("returns empty Set when no domains", async () => {
      const { getAllProcessedTrackIds } = await import("./supabase");

      mockClient.setNextResponse([], null);

      const result = await getAllProcessedTrackIds();

      expect(result.size).toBe(0);
    });

    it("handles null data", async () => {
      const { getAllProcessedTrackIds } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await getAllProcessedTrackIds();

      expect(result.size).toBe(0);
    });
  });

  describe("insertDomain", () => {
    it("inserts domain and returns it", async () => {
      const { insertDomain } = await import("./supabase");

      const newDomain = createDomainFixture();
      const insertedDomain = { id: "generated-id", created_at: "2025-12-10", ...newDomain };

      mockClient.setNextResponse(insertedDomain, null);

      const result = await insertDomain(newDomain);

      expect(result).toEqual(insertedDomain);
    });

    it("throws on insert error", async () => {
      const { insertDomain } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "23505", message: "Duplicate key" });

      await expect(
        insertDomain(createDomainFixture())
      ).rejects.toMatchObject({ code: "23505" });
    });
  });

  describe("getTodaySpend", () => {
    it("returns today's spend data", async () => {
      const { getTodaySpend } = await import("./supabase");

      const today = new Date().toISOString().split("T")[0];
      mockClient.setNextResponse({ date: today, total_cost_usd: 5.99, domain_count: 2 }, null);

      const result = await getTodaySpend();

      expect(result.date).toBe(today);
      expect(result.total_cost_usd).toBe(5.99);
      expect(result.domain_count).toBe(2);
    });

    it("returns zero values when no spend record exists", async () => {
      const { getTodaySpend } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "PGRST116" });

      const result = await getTodaySpend();

      expect(result.total_cost_usd).toBe(0);
      expect(result.domain_count).toBe(0);
    });
  });

  describe("incrementDailySpend", () => {
    it("updates existing spend record with correct calculated values", async () => {
      const { incrementDailySpend } = await import("./supabase");

      // First query returns existing record with $5 spent and 2 domains
      mockClient.setNextResponse({ date: "2025-12-10", total_cost_usd: 5, domain_count: 2 }, null);
      // Update succeeds
      mockClient.setNextResponse(null, null);

      await incrementDailySpend(2.99);

      // Verify from was called with daily_spend
      expect(mockClient.from).toHaveBeenCalledWith("daily_spend");

      // CRITICAL: Verify update() was called with the correct CALCULATED values
      // Should be: total_cost_usd: 5 + 2.99 = 7.99, domain_count: 2 + 1 = 3
      const calls = mockClient.getMethodCalls();
      const updateCall = calls.find(c => c.method === "update");
      expect(updateCall).toBeDefined();
      expect(updateCall?.args[0]).toEqual({
        total_cost_usd: 7.99,
        domain_count: 3,
      });
    });

    it("inserts new spend record when none exists", async () => {
      const { incrementDailySpend } = await import("./supabase");

      // No existing record (single() returns null)
      mockClient.setNextResponse(null, null);
      // Insert succeeds
      mockClient.setNextResponse(null, null);

      await incrementDailySpend(2.99);

      expect(mockClient.from).toHaveBeenCalledWith("daily_spend");

      // Verify insert was called with initial values
      const calls = mockClient.getMethodCalls();
      const insertCall = calls.find(c => c.method === "insert");
      expect(insertCall).toBeDefined();
      // First domain of the day should have the cost and count of 1
      expect(insertCall?.args[0]).toMatchObject({
        total_cost_usd: 2.99,
        domain_count: 1,
      });
    });
  });

  describe("updateDomain", () => {
    it("updates domain and returns updated record", async () => {
      const { updateDomain } = await import("./supabase");

      const updatedDomain = {
        id: "123",
        domain: "test.online",
        vercel_verified: true,
      };

      mockClient.setNextResponse(updatedDomain, null);

      const result = await updateDomain("test.online", { vercel_verified: true });

      expect(result).toEqual(updatedDomain);
    });
  });

  describe("getAllDomains", () => {
    it("returns all domains ordered by created_at DESC", async () => {
      const { getAllDomains } = await import("./supabase");

      const domains = [
        { id: "1", domain: "new.online", created_at: "2025-12-10" },
        { id: "2", domain: "old.online", created_at: "2025-12-09" },
      ];

      mockClient.setNextResponse(domains, null);

      const result = await getAllDomains();

      expect(result).toEqual(domains);

      // CRITICAL: Verify order() was called with correct parameters
      const calls = mockClient.getMethodCalls();
      const orderCall = calls.find(c => c.method === "order");
      expect(orderCall).toBeDefined();
      expect(orderCall?.args[0]).toBe("created_at");
      expect(orderCall?.args[1]).toEqual({ ascending: false });
    });

    it("queries the domains table with select all", async () => {
      const { getAllDomains } = await import("./supabase");

      mockClient.setNextResponse([], null);

      await getAllDomains();

      // Verify correct table and select
      expect(mockClient.from).toHaveBeenCalledWith("domains");
      const calls = mockClient.getMethodCalls();
      const selectCall = calls.find(c => c.method === "select");
      expect(selectCall?.args[0]).toBe("*");
    });

    it("returns empty array when no domains", async () => {
      const { getAllDomains } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await getAllDomains();

      expect(result).toEqual([]);
    });
  });

  describe("getDomainsNeedingVerification", () => {
    it("queries for unverified domains under 10 attempts", async () => {
      const { getDomainsNeedingVerification } = await import("./supabase");

      mockClient.setNextResponse([{ domain: "test.online", verification_attempts: 3 }], null);

      const result = await getDomainsNeedingVerification();

      expect(result).toHaveLength(1);
      expect(mockClient.from).toHaveBeenCalledWith("domains");
    });
  });
});
