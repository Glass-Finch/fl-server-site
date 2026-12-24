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
    const methods = [
      "select",
      "insert",
      "update",
      "upsert",
      "delete",
      "eq",
      "lt",
      "single",
      "order",
      "limit",
    ];

    methods.forEach((method) => {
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
      mockClient.setNextResponse(
        {
          id: "sync",
          locked_at: expiredTime,
          locked_by: "old-lock-id",
        },
        null
      );
      mockClient.setNextResponse(null, null);

      const result = await acquireSyncLock("new-lock-id");

      expect(result).toBe(true);
    });

    it("rejects when lock is held and not expired", async () => {
      const { acquireSyncLock } = await import("./supabase");

      // Existing lock from 1 minute ago (not expired)
      const recentTime = new Date(Date.now() - 1 * 60 * 1000).toISOString();
      mockClient.setNextResponse(
        {
          id: "sync",
          locked_at: recentTime,
          locked_by: "existing-lock-id",
        },
        null
      );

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

    it("writes correct lock data on upsert", async () => {
      const { acquireSyncLock } = await import("./supabase");

      mockClient.setNextResponse(null, null);
      mockClient.setNextResponse(null, null);

      const beforeTime = new Date().toISOString();
      await acquireSyncLock("my-unique-lock-456");
      const afterTime = new Date().toISOString();

      // CRITICAL: Verify the upsert was called with correct lock data
      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall).toBeDefined();

      const upsertData = upsertCall?.args[0] as {
        id: string;
        locked_at: string;
        locked_by: string;
      };
      expect(upsertData.id).toBe("sync");
      expect(upsertData.locked_by).toBe("my-unique-lock-456");

      // Verify locked_at is a valid timestamp within the test window
      const lockedAt = new Date(upsertData.locked_at).getTime();
      expect(lockedAt).toBeGreaterThanOrEqual(new Date(beforeTime).getTime());
      expect(lockedAt).toBeLessThanOrEqual(new Date(afterTime).getTime());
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
      const updateCall = calls.find((c) => c.method === "update");
      expect(updateCall).toBeDefined();
      expect(updateCall?.args[0]).toEqual({
        locked_at: null,
        locked_by: null,
      });

      // Verify .eq() constraints were applied (id = "sync" AND locked_by = lockId)
      const eqCalls = calls.filter((c) => c.method === "eq");
      expect(eqCalls.length).toBeGreaterThanOrEqual(2);
      expect(eqCalls.some((c) => c.args[0] === "id" && c.args[1] === "sync")).toBe(true);
      expect(eqCalls.some((c) => c.args[0] === "locked_by" && c.args[1] === "test-lock-id")).toBe(
        true
      );
    });

    it("only releases lock owned by the same lock ID", async () => {
      const { releaseSyncLock } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await releaseSyncLock("my-unique-lock-id");

      // Critical: verify the eq constraint uses the correct lockId
      const calls = mockClient.getMethodCalls();
      const eqCalls = calls.filter((c) => c.method === "eq");
      const lockedByConstraint = eqCalls.find((c) => c.args[0] === "locked_by");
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

      mockClient.setNextResponse(
        [{ track_id: "track1" }, { track_id: "track2" }, { track_id: "track3" }],
        null
      );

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

    it("throws on database error", async () => {
      const { getAllProcessedTrackIds } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Query failed", code: "42703" });

      await expect(getAllProcessedTrackIds()).rejects.toMatchObject({
        message: "Query failed",
        code: "42703",
      });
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

      await expect(insertDomain(createDomainFixture())).rejects.toMatchObject({ code: "23505" });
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

    it("throws on non-PGRST116 database error", async () => {
      const { getTodaySpend } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "42P01", message: "Table not found" });

      await expect(getTodaySpend()).rejects.toMatchObject({ code: "42P01" });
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
      const updateCall = calls.find((c) => c.method === "update");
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
      const insertCall = calls.find((c) => c.method === "insert");
      expect(insertCall).toBeDefined();
      // First domain of the day should have the cost and count of 1
      expect(insertCall?.args[0]).toMatchObject({
        total_cost_usd: 2.99,
        domain_count: 1,
      });
    });

    it("throws when update fails", async () => {
      const { incrementDailySpend } = await import("./supabase");

      // Existing record found
      mockClient.setNextResponse({ date: "2025-12-10", total_cost_usd: 5, domain_count: 2 }, null);
      // Update fails
      mockClient.setNextResponse(null, { message: "Update failed", code: "23505" });

      await expect(incrementDailySpend(2.99)).rejects.toMatchObject({
        message: "Update failed",
        code: "23505",
      });
    });

    it("throws when insert fails", async () => {
      const { incrementDailySpend } = await import("./supabase");

      // No existing record
      mockClient.setNextResponse(null, null);
      // Insert fails
      mockClient.setNextResponse(null, { message: "Insert failed", code: "23502" });

      await expect(incrementDailySpend(2.99)).rejects.toMatchObject({
        message: "Insert failed",
        code: "23502",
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
      const orderCall = calls.find((c) => c.method === "order");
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
      const selectCall = calls.find((c) => c.method === "select");
      expect(selectCall?.args[0]).toBe("*");
    });

    it("returns empty array when no domains", async () => {
      const { getAllDomains } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await getAllDomains();

      expect(result).toEqual([]);
    });

    it("throws on database error", async () => {
      const { getAllDomains } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Connection timeout", code: "ETIMEDOUT" });

      await expect(getAllDomains()).rejects.toMatchObject({
        message: "Connection timeout",
        code: "ETIMEDOUT",
      });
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

    it("throws on database error", async () => {
      const { getDomainsNeedingVerification } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error", code: "42P01" });

      await expect(getDomainsNeedingVerification()).rejects.toMatchObject({
        message: "Database error",
        code: "42P01",
      });
    });
  });

  describe("getPlaylistFromCache", () => {
    it("returns cached tracks when cache exists", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      const mockTracks = [
        {
          added_at: "2025-12-10T00:00:00Z",
          track: {
            id: "track1",
            name: "Song 1",
            artists: [{ name: "Artist" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
        {
          added_at: "2025-12-09T00:00:00Z",
          track: {
            id: "track2",
            name: "Song 2",
            artists: [{ name: "Artist" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
      ];
      mockClient.setNextResponse(
        { id: "current", tracks: mockTracks, snapshot_id: "snap123" },
        null
      );

      const result = await getPlaylistFromCache();

      expect(result).toEqual(mockTracks);
      expect(mockClient.from).toHaveBeenCalledWith("playlist_cache");
    });

    it("returns empty array when cache is empty (PGRST116)", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "PGRST116" });

      const result = await getPlaylistFromCache();

      expect(result).toEqual([]);
    });

    it("returns empty array when cache has no tracks", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      mockClient.setNextResponse({ id: "current", tracks: null, snapshot_id: null }, null);

      const result = await getPlaylistFromCache();

      expect(result).toEqual([]);
    });

    it("throws on non-PGRST116 database errors", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "42P01", message: "relation does not exist" });

      await expect(getPlaylistFromCache()).rejects.toMatchObject({ code: "42P01" });
    });

    it("filters out corrupted track entries", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      const mixedTracks = [
        // Valid track
        {
          added_at: "2025-12-10T00:00:00Z",
          track: {
            id: "track1",
            name: "Song 1",
            artists: [{ name: "Artist" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
        // Invalid - missing added_at
        { track: { id: "track2", name: "Song 2" } },
        // Invalid - added_at is not a string
        { added_at: 12345, track: { id: "track3" } },
        // Valid - null track (local file)
        { added_at: "2025-12-09T00:00:00Z", track: null },
        // Invalid - track.id is not a string
        { added_at: "2025-12-08T00:00:00Z", track: { id: 123, name: "Bad ID" } },
      ];
      mockClient.setNextResponse(
        { id: "current", tracks: mixedTracks, snapshot_id: "snap123" },
        null
      );

      const result = await getPlaylistFromCache();

      // Should only return the 2 valid tracks
      expect(result).toHaveLength(2);
      expect(result[0].track?.id).toBe("track1");
      expect(result[1].track).toBeNull();
    });

    it("filters out null and primitive entries in tracks array", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      const mixedTracks = [
        // Valid track
        {
          added_at: "2025-12-10T00:00:00Z",
          track: {
            id: "track1",
            name: "Song 1",
            artists: [{ name: "Artist" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
        // Invalid - null entry (not an object)
        null,
        // Invalid - string entry (not an object)
        "invalid-string",
        // Invalid - number entry (not an object)
        12345,
        // Invalid - track is a string (not null and not object)
        { added_at: "2025-12-08T00:00:00Z", track: "not-an-object" },
        // Invalid - track is a number (not null and not object)
        { added_at: "2025-12-07T00:00:00Z", track: 999 },
      ];
      mockClient.setNextResponse(
        { id: "current", tracks: mixedTracks, snapshot_id: "snap123" },
        null
      );

      const result = await getPlaylistFromCache();

      // Should only return the 1 valid track
      expect(result).toHaveLength(1);
      expect(result[0].track?.id).toBe("track1");
    });

    it("queries correct table and id", async () => {
      const { getPlaylistFromCache } = await import("./supabase");

      mockClient.setNextResponse({ id: "current", tracks: [], snapshot_id: null }, null);

      await getPlaylistFromCache();

      expect(mockClient.from).toHaveBeenCalledWith("playlist_cache");
      const calls = mockClient.getMethodCalls();
      const eqCall = calls.find((c) => c.method === "eq");
      expect(eqCall?.args[0]).toBe("id");
      expect(eqCall?.args[1]).toBe("current");
    });
  });

  describe("upsertPlaylistCache", () => {
    it("upserts tracks with correct data", async () => {
      const { upsertPlaylistCache } = await import("./supabase");

      const mockTracks = [
        {
          added_at: "2025-12-10T00:00:00Z",
          track: {
            id: "track1",
            name: "Song 1",
            artists: [{ name: "Artist" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
      ];
      mockClient.setNextResponse(null, null);

      await upsertPlaylistCache(mockTracks, "snapshot123");

      expect(mockClient.from).toHaveBeenCalledWith("playlist_cache");
      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall).toBeDefined();
      expect(upsertCall?.args[0]).toMatchObject({
        id: "current",
        tracks: mockTracks,
        snapshot_id: "snapshot123",
      });
    });

    it("throws on upsert error", async () => {
      const { upsertPlaylistCache } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      await expect(upsertPlaylistCache([], "snap123")).rejects.toMatchObject({
        message: "Database error",
      });
    });

    it("handles null snapshot_id", async () => {
      const { upsertPlaylistCache } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await upsertPlaylistCache([], null);

      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall?.args[0]).toMatchObject({
        id: "current",
        tracks: [],
        snapshot_id: null,
      });
    });
  });

  describe("getSyncState", () => {
    it("returns sync state when found", async () => {
      const { getSyncState } = await import("./supabase");

      const mockState = {
        id: 1,
        last_sync_at: "2025-12-10T00:00:00Z",
        last_snapshot_id: "snap_123",
        last_track_added_at: "2025-12-09T00:00:00Z",
      };
      mockClient.setNextResponse(mockState, null);

      const result = await getSyncState();

      expect(result).toEqual(mockState);
      expect(mockClient.from).toHaveBeenCalledWith("sync_state");
    });

    it("returns null when not found (PGRST116)", async () => {
      const { getSyncState } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "PGRST116" });

      const result = await getSyncState();

      expect(result).toBeNull();
    });

    it("throws on database error", async () => {
      const { getSyncState } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "42P01", message: "Table not found" });

      await expect(getSyncState()).rejects.toMatchObject({ code: "42P01" });
    });
  });

  describe("updateSyncState", () => {
    it("updates sync state with snapshotId only", async () => {
      const { updateSyncState } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await updateSyncState("new_snapshot_123");

      expect(mockClient.from).toHaveBeenCalledWith("sync_state");
      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall).toBeDefined();
      expect(upsertCall?.args[0]).toMatchObject({
        id: 1,
        last_snapshot_id: "new_snapshot_123",
      });
      // Should have last_sync_at as an ISO string
      expect(typeof (upsertCall?.args[0] as { last_sync_at: string }).last_sync_at).toBe("string");
    });

    it("updates sync state with lastTrackAddedAt when provided", async () => {
      const { updateSyncState } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await updateSyncState("snapshot_456", "2025-12-10T12:00:00Z");

      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall?.args[0]).toMatchObject({
        id: 1,
        last_snapshot_id: "snapshot_456",
        last_track_added_at: "2025-12-10T12:00:00Z",
      });
    });

    it("handles null snapshotId", async () => {
      const { updateSyncState } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await updateSyncState(null);

      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall?.args[0]).toMatchObject({
        id: 1,
        last_snapshot_id: null,
      });
    });

    it("throws on database error", async () => {
      const { updateSyncState } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      await expect(updateSyncState("snap")).rejects.toMatchObject({ message: "Database error" });
    });
  });

  describe("getDomainsNeedingVercelSetup", () => {
    it("returns domains where vercel_domain_added is false", async () => {
      const { getDomainsNeedingVercelSetup } = await import("./supabase");

      const mockDomains = [
        { domain: "test1.online", vercel_domain_added: false },
        { domain: "test2.online", vercel_domain_added: false },
      ];
      mockClient.setNextResponse(mockDomains, null);

      const result = await getDomainsNeedingVercelSetup();

      expect(result).toEqual(mockDomains);
      expect(mockClient.from).toHaveBeenCalledWith("domains");

      // Verify the eq constraint
      const calls = mockClient.getMethodCalls();
      const eqCall = calls.find((c) => c.method === "eq");
      expect(eqCall?.args[0]).toBe("vercel_domain_added");
      expect(eqCall?.args[1]).toBe(false);
    });

    it("returns empty array when no domains need setup", async () => {
      const { getDomainsNeedingVercelSetup } = await import("./supabase");

      mockClient.setNextResponse([], null);

      const result = await getDomainsNeedingVercelSetup();

      expect(result).toEqual([]);
    });

    it("returns empty array when data is null", async () => {
      const { getDomainsNeedingVercelSetup } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await getDomainsNeedingVercelSetup();

      expect(result).toEqual([]);
    });

    it("throws on database error", async () => {
      const { getDomainsNeedingVercelSetup } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      await expect(getDomainsNeedingVercelSetup()).rejects.toMatchObject({
        message: "Database error",
      });
    });
  });

  describe("getDomainsNeedingNameservers", () => {
    it("returns verified domains without nameservers set", async () => {
      const { getDomainsNeedingNameservers } = await import("./supabase");

      const mockDomains = [
        { domain: "verified.online", vercel_verified: true, vercel_nameservers_set: false },
      ];
      mockClient.setNextResponse(mockDomains, null);

      const result = await getDomainsNeedingNameservers();

      expect(result).toEqual(mockDomains);
      expect(mockClient.from).toHaveBeenCalledWith("domains");

      // Verify the eq constraints
      const calls = mockClient.getMethodCalls();
      const eqCalls = calls.filter((c) => c.method === "eq");
      expect(eqCalls.some((c) => c.args[0] === "vercel_verified" && c.args[1] === true)).toBe(true);
      expect(
        eqCalls.some((c) => c.args[0] === "vercel_nameservers_set" && c.args[1] === false)
      ).toBe(true);
    });

    it("returns empty array when no domains need nameservers", async () => {
      const { getDomainsNeedingNameservers } = await import("./supabase");

      mockClient.setNextResponse([], null);

      const result = await getDomainsNeedingNameservers();

      expect(result).toEqual([]);
    });

    it("throws on database error", async () => {
      const { getDomainsNeedingNameservers } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      await expect(getDomainsNeedingNameservers()).rejects.toMatchObject({
        message: "Database error",
      });
    });
  });

  describe("getDomainByName", () => {
    it("returns domain when found", async () => {
      const { getDomainByName } = await import("./supabase");

      const mockDomain = {
        id: "123",
        domain: "found.online",
        track_id: "track123",
      };
      mockClient.setNextResponse(mockDomain, null);

      const result = await getDomainByName("found.online");

      expect(result).toEqual(mockDomain);
      expect(mockClient.from).toHaveBeenCalledWith("domains");

      // Verify the eq constraint uses domain name
      const calls = mockClient.getMethodCalls();
      const eqCall = calls.find((c) => c.method === "eq");
      expect(eqCall?.args[0]).toBe("domain");
      expect(eqCall?.args[1]).toBe("found.online");
    });

    it("returns null when not found (PGRST116)", async () => {
      const { getDomainByName } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "PGRST116" });

      const result = await getDomainByName("notfound.online");

      expect(result).toBeNull();
    });

    it("throws on database error", async () => {
      const { getDomainByName } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "42P01", message: "Table not found" });

      await expect(getDomainByName("test.online")).rejects.toMatchObject({ code: "42P01" });
    });
  });

  describe("insertLog", () => {
    it("inserts log entry successfully", async () => {
      const { insertLog } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await insertLog("info", "Test message", { key: "value" });

      expect(mockClient.from).toHaveBeenCalledWith("sync_logs");
      const calls = mockClient.getMethodCalls();
      const insertCall = calls.find((c) => c.method === "insert");
      expect(insertCall).toBeDefined();
      expect(insertCall?.args[0]).toEqual({
        level: "info",
        message: "Test message",
        metadata: { key: "value" },
      });
    });

    it("does not throw on database error (graceful failure)", async () => {
      const { insertLog } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      // Should not throw - logging failures shouldn't break sync
      await insertLog("error", "Test error");
    });

    it("uses empty object for metadata when not provided", async () => {
      const { insertLog } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      await insertLog("warn", "Warning message");

      const calls = mockClient.getMethodCalls();
      const insertCall = calls.find((c) => c.method === "insert");
      expect(insertCall?.args[0]).toEqual({
        level: "warn",
        message: "Warning message",
        metadata: {},
      });
    });
  });

  describe("getRecentLogs", () => {
    it("returns logs in chronological order (oldest first)", async () => {
      const { getRecentLogs } = await import("./supabase");

      // Mock returns newest first (from DB), function should reverse
      const mockLogs = [
        { id: "3", timestamp: "2025-12-10T03:00:00Z", level: "info", message: "Third" },
        { id: "2", timestamp: "2025-12-10T02:00:00Z", level: "info", message: "Second" },
        { id: "1", timestamp: "2025-12-10T01:00:00Z", level: "info", message: "First" },
      ];
      mockClient.setNextResponse(mockLogs, null);

      const result = await getRecentLogs(50);

      // Should be reversed to chronological order
      expect(result[0].message).toBe("First");
      expect(result[1].message).toBe("Second");
      expect(result[2].message).toBe("Third");
    });

    it("returns empty array on error", async () => {
      const { getRecentLogs } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Database error" });

      const result = await getRecentLogs();

      expect(result).toEqual([]);
    });

    it("uses default limit of 50", async () => {
      const { getRecentLogs } = await import("./supabase");

      mockClient.setNextResponse([], null);

      await getRecentLogs();

      expect(mockClient.from).toHaveBeenCalledWith("sync_logs");

      // Verify limit() was called with default value of 50
      const calls = mockClient.getMethodCalls();
      const limitCall = calls.find((c) => c.method === "limit");
      expect(limitCall).toBeDefined();
      expect(limitCall?.args[0]).toBe(50);
    });

    it("uses custom limit when provided", async () => {
      const { getRecentLogs } = await import("./supabase");

      mockClient.setNextResponse([], null);

      await getRecentLogs(10);

      expect(mockClient.from).toHaveBeenCalledWith("sync_logs");

      // Verify limit() was called with custom value
      const calls = mockClient.getMethodCalls();
      const limitCall = calls.find((c) => c.method === "limit");
      expect(limitCall).toBeDefined();
      expect(limitCall?.args[0]).toBe(10);
    });

    it("handles null data gracefully", async () => {
      const { getRecentLogs } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await getRecentLogs();

      expect(result).toEqual([]);
    });
  });

  describe("getErrorMessage (via domain functions)", () => {
    it("extracts message from Error instance", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });
      mockClient.setNextResponse(existingDomain, null);
      // Simulate throwing an actual Error
      mockClient.setNextResponse(null, new Error("Real error message"));

      const result = await disableDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Real error message");
    });

    it("extracts message from object with message property", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });
      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, { message: "Object message" });

      const result = await disableDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Object message");
    });

    it("handles string errors", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });
      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, "String error");

      const result = await disableDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("String error");
    });

    it("returns Unknown error for unhandled types", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });
      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, 12345); // number, not handled

      const result = await disableDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Unknown error");
    });
  });

  describe("disableDomain", () => {
    it("returns error when domain not found", async () => {
      const { disableDomain } = await import("./supabase");

      // getDomainByName returns null
      mockClient.setNextResponse(null, null);

      const result = await disableDomain("notfound.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Domain not found: notfound.online");
    });

    it("disables domain and returns previous state", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online", disabled: false });
      const updatedDomain = { ...existingDomain, disabled: true };

      // getDomainByName returns existing domain
      mockClient.setNextResponse(existingDomain, null);
      // updateDomain succeeds
      mockClient.setNextResponse(updatedDomain, null);
      // insertLog succeeds
      mockClient.setNextResponse(null, null);

      const result = await disableDomain("test.online");

      expect(result.success).toBe(true);
      expect(result.domain?.disabled).toBe(true);
      expect(result.previousState).toEqual({ disabled: false });
    });

    it("calls updateDomain with disabled: true", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online", disabled: false });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse({ ...existingDomain, disabled: true }, null);
      mockClient.setNextResponse(null, null);

      await disableDomain("test.online");

      // Verify update was called with correct params
      const calls = mockClient.getMethodCalls();
      const updateCall = calls.find((c) => c.method === "update");
      expect(updateCall).toBeDefined();
      expect(updateCall?.args[0]).toEqual({ disabled: true });
    });

    it("returns error on database failure", async () => {
      const { disableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, { message: "Database error" });

      const result = await disableDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Database error");
    });
  });

  describe("enableDomain", () => {
    it("returns error when domain not found", async () => {
      const { enableDomain } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await enableDomain("notfound.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Domain not found: notfound.online");
    });

    it("enables domain and clears redirect", async () => {
      const { enableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({
        domain: "test.online",
        disabled: true,
        redirect_to: "https://old.com",
      });
      const updatedDomain = { ...existingDomain, disabled: false, redirect_to: null };

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(updatedDomain, null);
      mockClient.setNextResponse(null, null);

      const result = await enableDomain("test.online");

      expect(result.success).toBe(true);
      expect(result.domain?.disabled).toBe(false);
      expect(result.domain?.redirect_to).toBeNull();
      expect(result.previousState).toEqual({
        disabled: true,
        redirect_to: "https://old.com",
      });
    });

    it("calls updateDomain with disabled: false and redirect_to: null", async () => {
      const { enableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online", disabled: true });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse({ ...existingDomain, disabled: false, redirect_to: null }, null);
      mockClient.setNextResponse(null, null);

      await enableDomain("test.online");

      const calls = mockClient.getMethodCalls();
      const updateCall = calls.find((c) => c.method === "update");
      expect(updateCall).toBeDefined();
      expect(updateCall?.args[0]).toEqual({ disabled: false, redirect_to: null });
    });

    it("returns error on database failure", async () => {
      const { enableDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, { message: "Connection refused" });

      const result = await enableDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Connection refused");
    });
  });

  describe("setDomainRedirect", () => {
    it("returns error when domain not found", async () => {
      const { setDomainRedirect } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await setDomainRedirect("notfound.online", "https://target.com");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Domain not found: notfound.online");
    });

    it("returns error for invalid URL", async () => {
      const { setDomainRedirect } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });
      mockClient.setNextResponse(existingDomain, null);

      const result = await setDomainRedirect("test.online", "not-a-valid-url");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Invalid URL: not-a-valid-url");
    });

    it("sets redirect URL and returns previous state", async () => {
      const { setDomainRedirect } = await import("./supabase");

      const existingDomain = createDomainFixture({
        domain: "test.online",
        redirect_to: null,
      });
      const updatedDomain = { ...existingDomain, redirect_to: "https://newsite.com" };

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(updatedDomain, null);
      mockClient.setNextResponse(null, null);

      const result = await setDomainRedirect("test.online", "https://newsite.com");

      expect(result.success).toBe(true);
      expect(result.domain?.redirect_to).toBe("https://newsite.com");
      expect(result.previousState).toEqual({ redirect_to: null });
    });

    it("clears redirect when null is passed", async () => {
      const { setDomainRedirect } = await import("./supabase");

      const existingDomain = createDomainFixture({
        domain: "test.online",
        redirect_to: "https://old.com",
      });
      const updatedDomain = { ...existingDomain, redirect_to: null };

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(updatedDomain, null);
      mockClient.setNextResponse(null, null);

      const result = await setDomainRedirect("test.online", null);

      expect(result.success).toBe(true);
      expect(result.domain?.redirect_to).toBeNull();
      expect(result.previousState).toEqual({ redirect_to: "https://old.com" });
    });

    it("calls updateDomain with correct redirect_to value", async () => {
      const { setDomainRedirect } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse({ ...existingDomain, redirect_to: "https://target.com" }, null);
      mockClient.setNextResponse(null, null);

      await setDomainRedirect("test.online", "https://target.com");

      const calls = mockClient.getMethodCalls();
      const updateCall = calls.find((c) => c.method === "update");
      expect(updateCall).toBeDefined();
      expect(updateCall?.args[0]).toEqual({ redirect_to: "https://target.com" });
    });

    it("returns error on database failure", async () => {
      const { setDomainRedirect } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, { message: "Timeout" });

      const result = await setDomainRedirect("test.online", "https://target.com");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Timeout");
    });
  });

  describe("removeDomain", () => {
    it("returns error when domain not found", async () => {
      const { removeDomain } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await removeDomain("notfound.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Domain not found: notfound.online");
    });

    it("removes domain and returns removed domain data", async () => {
      const { removeDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({
        domain: "test.online",
        track_name: "Test Track",
      });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, null); // delete succeeds
      mockClient.setNextResponse(null, null); // insertLog succeeds

      const result = await removeDomain("test.online");

      expect(result.success).toBe(true);
      expect(result.domain?.domain).toBe("test.online");
      expect(result.previousState).toEqual(existingDomain);
    });

    it("calls delete with correct domain filter", async () => {
      const { removeDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, null);
      mockClient.setNextResponse(null, null);

      await removeDomain("test.online");

      expect(mockClient.from).toHaveBeenCalledWith("domains");
      const calls = mockClient.getMethodCalls();
      const deleteCall = calls.find((c) => c.method === "delete");
      expect(deleteCall).toBeDefined();
      const eqCall = calls.find((c) => c.method === "eq" && c.args[0] === "domain");
      expect(eqCall?.args[1]).toBe("test.online");
    });

    it("returns error on database failure", async () => {
      const { removeDomain } = await import("./supabase");

      const existingDomain = createDomainFixture({ domain: "test.online" });

      mockClient.setNextResponse(existingDomain, null);
      mockClient.setNextResponse(null, { message: "Foreign key constraint" });

      const result = await removeDomain("test.online");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Foreign key constraint");
    });
  });

  describe("getSpotifyTokens", () => {
    it("returns tokens when found", async () => {
      const { getSpotifyTokens } = await import("./supabase");

      const tokens = {
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        token_expires_at: "2025-12-17T20:00:00Z",
      };

      mockClient.setNextResponse(tokens, null);

      const result = await getSpotifyTokens();

      expect(result).toEqual(tokens);
      expect(mockClient.from).toHaveBeenCalledWith("spotify_tokens");
    });

    it("reads through a client that never uses the fetch cache (Issue #226)", async () => {
      const { getSpotifyTokens } = await import("./supabase");
      mockClient.setNextResponse(null, { code: "PGRST116", message: "No rows returned" });
      const fetchSpy = vi.fn().mockResolvedValue(new Response("{}"));
      vi.stubGlobal("fetch", fetchSpy);

      await getSpotifyTokens();

      const options = createClientMock.mock.calls.at(-1)?.[2] as {
        global: { fetch: (input: string, init?: RequestInit) => Promise<Response> };
      };
      await options.global.fetch("https://test.supabase.co/rest/v1/spotify_tokens", {
        method: "GET",
      });

      expect(fetchSpy).toHaveBeenCalledWith("https://test.supabase.co/rest/v1/spotify_tokens", {
        method: "GET",
        cache: "no-store",
      });
      vi.unstubAllGlobals();
    });

    it("returns null when no tokens exist (PGRST116)", async () => {
      const { getSpotifyTokens } = await import("./supabase");

      mockClient.setNextResponse(null, { code: "PGRST116", message: "No rows returned" });

      const result = await getSpotifyTokens();

      expect(result).toBeNull();
    });

    it("throws on other database errors", async () => {
      const { getSpotifyTokens } = await import("./supabase");

      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      mockClient.setNextResponse(null, { code: "ETIMEDOUT", message: "Connection timeout" });

      await expect(getSpotifyTokens()).rejects.toMatchObject({
        code: "ETIMEDOUT",
        message: "Connection timeout",
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        "Failed to fetch Spotify tokens:",
        expect.objectContaining({ code: "ETIMEDOUT" })
      );

      consoleSpy.mockRestore();
    });
  });

  describe("saveSpotifyTokens", () => {
    it("saves tokens successfully", async () => {
      const { saveSpotifyTokens } = await import("./supabase");

      const tokens = {
        access_token: "new-access-token",
        refresh_token: "new-refresh-token",
        token_expires_at: "2025-12-17T21:00:00Z",
      };

      mockClient.setNextResponse(null, null);

      await expect(saveSpotifyTokens(tokens)).resolves.toBeUndefined();

      expect(mockClient.from).toHaveBeenCalledWith("spotify_tokens");
      const calls = mockClient.getMethodCalls();
      const upsertCall = calls.find((c) => c.method === "upsert");
      expect(upsertCall).toBeDefined();
      expect(upsertCall?.args[0]).toMatchObject({
        id: "singleton",
        access_token: "new-access-token",
        refresh_token: "new-refresh-token",
        token_expires_at: "2025-12-17T21:00:00Z",
      });
    });

    it("throws on database error", async () => {
      const { saveSpotifyTokens } = await import("./supabase");

      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const tokens = {
        access_token: "new-access-token",
        refresh_token: "new-refresh-token",
        token_expires_at: "2025-12-17T21:00:00Z",
      };

      mockClient.setNextResponse(null, { code: "23505", message: "Unique constraint violation" });

      await expect(saveSpotifyTokens(tokens)).rejects.toMatchObject({
        code: "23505",
        message: "Unique constraint violation",
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        "Failed to save Spotify tokens:",
        expect.objectContaining({ code: "23505" })
      );

      consoleSpy.mockRestore();
    });
  });

  // Helper to create mock playlist tracks
  function createMockTrack(id: string, name: string, artist: string) {
    return {
      added_at: "2025-12-10T00:00:00Z",
      track: {
        id,
        name,
        artists: [{ name: artist }],
        album: { name: "Test Album" },
        external_urls: { spotify: `https://open.spotify.com/track/${id}` },
      },
    };
  }

  describe("detectPlaylistChanges", () => {
    it("detects added tracks", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks = [createMockTrack("track1", "Song 1", "Artist 1")];
      const newTracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track2", "Song 2", "Artist 2"),
      ];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes).toHaveLength(1);
      expect(changes[0]).toEqual({
        trackId: "track2",
        trackName: "Song 2",
        artist: "Artist 2",
        action: "added",
        position: 1,
      });
    });

    it("detects removed tracks", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track2", "Song 2", "Artist 2"),
      ];
      const newTracks = [createMockTrack("track1", "Song 1", "Artist 1")];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes).toHaveLength(1);
      expect(changes[0]).toEqual({
        trackId: "track2",
        trackName: "Song 2",
        artist: "Artist 2",
        action: "removed",
        position: 1,
      });
    });

    it("detects both additions and removals", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track2", "Song 2", "Artist 2"),
      ];
      const newTracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track3", "Song 3", "Artist 3"),
      ];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes).toHaveLength(2);
      expect(changes).toContainEqual({
        trackId: "track3",
        trackName: "Song 3",
        artist: "Artist 3",
        action: "added",
        position: 1,
      });
      expect(changes).toContainEqual({
        trackId: "track2",
        trackName: "Song 2",
        artist: "Artist 2",
        action: "removed",
        position: 1,
      });
    });

    it("returns empty array when no changes", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const tracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track2", "Song 2", "Artist 2"),
      ];

      const changes = detectPlaylistChanges(tracks, tracks);

      expect(changes).toHaveLength(0);
    });

    it("filters out tracks with null track field", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks = [{ added_at: "2025-12-10T00:00:00Z", track: null }];
      const newTracks = [
        { added_at: "2025-12-10T00:00:00Z", track: null },
        createMockTrack("track1", "Song 1", "Artist 1"),
      ];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes).toHaveLength(1);
      expect(changes[0].trackId).toBe("track1");
      expect(changes[0].action).toBe("added");
    });

    it("handles empty old playlist (first sync)", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks: ReturnType<typeof createMockTrack>[] = [];
      const newTracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track2", "Song 2", "Artist 2"),
      ];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes).toHaveLength(2);
      expect(changes.every((c) => c.action === "added")).toBe(true);
    });

    it("handles empty new playlist (all removed)", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks = [
        createMockTrack("track1", "Song 1", "Artist 1"),
        createMockTrack("track2", "Song 2", "Artist 2"),
      ];
      const newTracks: ReturnType<typeof createMockTrack>[] = [];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes).toHaveLength(2);
      expect(changes.every((c) => c.action === "removed")).toBe(true);
    });

    it("joins multiple artists with comma", async () => {
      const { detectPlaylistChanges } = await import("./supabase");

      const oldTracks: ReturnType<typeof createMockTrack>[] = [];
      const newTracks = [
        {
          added_at: "2025-12-10T00:00:00Z",
          track: {
            id: "track1",
            name: "Collab Song",
            artists: [{ name: "Artist A" }, { name: "Artist B" }, { name: "Artist C" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
      ];

      const changes = detectPlaylistChanges(oldTracks, newTracks);

      expect(changes[0].artist).toBe("Artist A, Artist B, Artist C");
    });
  });

  describe("recordPlaylistHistory", () => {
    it("inserts changes to playlist_history table", async () => {
      const { recordPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const changes = [
        {
          trackId: "t1",
          trackName: "Song 1",
          artist: "Artist 1",
          action: "added" as const,
          position: 0,
        },
        {
          trackId: "t2",
          trackName: "Song 2",
          artist: "Artist 2",
          action: "removed" as const,
          position: 1,
        },
      ];

      await recordPlaylistHistory(changes, "snap123");

      expect(mockClient.from).toHaveBeenCalledWith("playlist_history");
      const calls = mockClient.getMethodCalls();
      const insertCall = calls.find((c) => c.method === "insert");
      expect(insertCall).toBeDefined();
      expect(insertCall?.args[0]).toEqual([
        {
          track_id: "t1",
          track_name: "Song 1",
          artist: "Artist 1",
          action: "added",
          snapshot_id: "snap123",
          position: 0,
        },
        {
          track_id: "t2",
          track_name: "Song 2",
          artist: "Artist 2",
          action: "removed",
          snapshot_id: "snap123",
          position: 1,
        },
      ]);
    });

    it("does nothing when changes array is empty", async () => {
      const { recordPlaylistHistory } = await import("./supabase");

      await recordPlaylistHistory([], "snap123");

      // from() should not be called
      expect(mockClient.from).not.toHaveBeenCalled();
    });

    it("throws on insert error", async () => {
      const { recordPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Insert failed" });

      const changes = [
        {
          trackId: "t1",
          trackName: "Song 1",
          artist: "Artist 1",
          action: "added" as const,
          position: 0,
        },
      ];

      await expect(recordPlaylistHistory(changes, "snap123")).rejects.toThrow(
        "Failed to record playlist history: Insert failed"
      );
    });
  });

  describe("getPlaylistHistory", () => {
    it("returns history entries in correct format", async () => {
      const { getPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse(
        [
          {
            track_id: "t1",
            track_name: "Song 1",
            artist: "Artist 1",
            action: "added",
            occurred_at: "2025-12-10T00:00:00Z",
          },
          {
            track_id: "t2",
            track_name: "Song 2",
            artist: "Artist 2",
            action: "removed",
            occurred_at: "2025-12-09T00:00:00Z",
          },
        ],
        null
      );

      const result = await getPlaylistHistory();

      expect(result).toEqual([
        {
          trackId: "t1",
          trackName: "Song 1",
          artist: "Artist 1",
          action: "added",
          occurredAt: "2025-12-10T00:00:00Z",
        },
        {
          trackId: "t2",
          trackName: "Song 2",
          artist: "Artist 2",
          action: "removed",
          occurredAt: "2025-12-09T00:00:00Z",
        },
      ]);
    });

    it("respects limit parameter", async () => {
      const { getPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse([], null);

      await getPlaylistHistory(10);

      const calls = mockClient.getMethodCalls();
      const limitCall = calls.find((c) => c.method === "limit");
      expect(limitCall?.args[0]).toBe(10);
    });

    it("uses default limit of 50", async () => {
      const { getPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse([], null);

      await getPlaylistHistory();

      const calls = mockClient.getMethodCalls();
      const limitCall = calls.find((c) => c.method === "limit");
      expect(limitCall?.args[0]).toBe(50);
    });

    it("orders by occurred_at descending", async () => {
      const { getPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse([], null);

      await getPlaylistHistory();

      const calls = mockClient.getMethodCalls();
      const orderCall = calls.find((c) => c.method === "order");
      expect(orderCall?.args[0]).toBe("occurred_at");
      expect(orderCall?.args[1]).toEqual({ ascending: false });
    });

    it("throws on query error", async () => {
      const { getPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse(null, { message: "Query failed" });

      await expect(getPlaylistHistory()).rejects.toThrow(
        "Failed to get playlist history: Query failed"
      );
    });

    it("returns empty array when data is null", async () => {
      const { getPlaylistHistory } = await import("./supabase");

      mockClient.setNextResponse(null, null);

      const result = await getPlaylistHistory();

      expect(result).toEqual([]);
    });
  });
});
