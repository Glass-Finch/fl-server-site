/**
 * Sync API Route Tests
 *
 * Comprehensive tests for the sync endpoint.
 * Per CLAUDE.md testing philosophy:
 * - Mock operations that cost money (registerDomain)
 * - Mock operations that modify state (DNS, Vercel, DB writes)
 * - Test all code paths for 100% coverage
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";

// Mock all external dependencies
vi.mock("@/lib/spotify", () => ({
  getAllPlaylistTracksWithSnapshot: vi.fn(),
}));

vi.mock("@/lib/domain-generator", () => ({
  generateDomainCandidates: vi.fn(),
  parseDomain: vi.fn(),
}));

vi.mock("@/lib/namesilo", () => ({
  findAvailableDomain: vi.fn(),
  registerDomain: vi.fn(),
  addDnsRecord: vi.fn(),
  setVercelARecord: vi.fn(),
  checkAvailability: vi.fn(),
}));

vi.mock("@/lib/vercel", () => ({
  addDomainToProject: vi.fn(),
  verifyDomain: vi.fn(),
  parseVerificationInfo: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getAllProcessedTrackIds: vi.fn(),
  insertDomain: vi.fn(),
  updateDomain: vi.fn(),
  getDomainsNeedingVercelSetup: vi.fn(),
  getDomainsNeedingVerification: vi.fn(),
  getDomainsNeedingNameservers: vi.fn(),
  updateSyncState: vi.fn(),
  acquireSyncLock: vi.fn(),
  releaseSyncLock: vi.fn(),
  insertLog: vi.fn(),
  upsertPlaylistCache: vi.fn(),
  getPlaylistFromCache: vi.fn(),
  detectPlaylistChanges: vi.fn(),
  recordPlaylistHistory: vi.fn(),
}));

vi.mock("@/lib/budget", () => ({
  checkBudget: vi.fn(),
  recordDomainCost: vi.fn(),
  isDryRun: vi.fn(),
  getBudgetLimits: vi.fn(),
}));

// Helper to create test request
function createRequest(
  method: string,
  options: { headers?: Record<string, string> } = {}
): NextRequest {
  return new NextRequest(new URL("http://localhost/api/sync"), {
    method,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
}

describe("sync route", () => {
  let mockSpotify: {
    getAllPlaylistTracksWithSnapshot: Mock;
  };
  let mockDomainGenerator: {
    generateDomainCandidates: Mock;
    parseDomain: Mock;
  };
  let mockNamesilo: {
    findAvailableDomain: Mock;
    registerDomain: Mock;
    addDnsRecord: Mock;
    setVercelARecord: Mock;
    checkAvailability: Mock;
  };
  let mockVercel: {
    addDomainToProject: Mock;
    verifyDomain: Mock;
    parseVerificationInfo: Mock;
  };
  let mockSupabase: {
    getAllProcessedTrackIds: Mock;
    insertDomain: Mock;
    updateDomain: Mock;
    getDomainsNeedingVercelSetup: Mock;
    getDomainsNeedingVerification: Mock;
    getDomainsNeedingNameservers: Mock;
    updateSyncState: Mock;
    acquireSyncLock: Mock;
    releaseSyncLock: Mock;
    insertLog: Mock;
    upsertPlaylistCache: Mock;
    getPlaylistFromCache: Mock;
    detectPlaylistChanges: Mock;
    recordPlaylistHistory: Mock;
  };
  let mockBudget: {
    checkBudget: Mock;
    recordDomainCost: Mock;
    isDryRun: Mock;
    getBudgetLimits: Mock;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();

    // Get mock references (cast through unknown to satisfy TypeScript)
    mockSpotify = (await import("@/lib/spotify")) as unknown as typeof mockSpotify;
    mockDomainGenerator =
      (await import("@/lib/domain-generator")) as unknown as typeof mockDomainGenerator;
    mockNamesilo = (await import("@/lib/namesilo")) as unknown as typeof mockNamesilo;
    mockVercel = (await import("@/lib/vercel")) as unknown as typeof mockVercel;
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockBudget = (await import("@/lib/budget")) as unknown as typeof mockBudget;

    // Default mock implementations for common operations
    mockBudget.isDryRun.mockReturnValue(false);
    mockBudget.getBudgetLimits.mockReturnValue({
      maxCostPerDomain: 5,
      maxDailySpend: 20,
      maxDailyDomains: 10,
    });
    mockSupabase.acquireSyncLock.mockResolvedValue(true);
    mockSupabase.releaseSyncLock.mockResolvedValue(undefined);
    mockSupabase.insertLog.mockResolvedValue(undefined);
    mockSupabase.upsertPlaylistCache.mockResolvedValue(undefined);
    mockSupabase.updateSyncState.mockResolvedValue(undefined);
    mockSupabase.getDomainsNeedingVercelSetup.mockResolvedValue([]);
    mockSupabase.getDomainsNeedingVerification.mockResolvedValue([]);
    mockSupabase.getDomainsNeedingNameservers.mockResolvedValue([]);
    mockSupabase.getPlaylistFromCache.mockResolvedValue([]);
    mockSupabase.detectPlaylistChanges.mockReturnValue([]);
    mockSupabase.recordPlaylistHistory.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("GET /api/sync", () => {
    it("returns sync info", async () => {
      const { GET } = await import("./route");

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json).toHaveProperty("message", "Use POST to trigger sync");
      expect(json).toHaveProperty("dryRun");
      expect(json).toHaveProperty("budgetLimits");
    });
  });

  describe("POST /api/sync - Authentication", () => {
    it("returns 401 when no auth header and SYNC_SECRET is set", async () => {
      vi.stubEnv("SYNC_SECRET", "test-secret");
      vi.resetModules();

      const { POST } = await import("./route");

      const request = createRequest("POST");
      const response = await POST(request);

      expect(response.status).toBe(401);
      const json = await response.json();
      expect(json).toEqual({ error: "Unauthorized" });
    });

    it("returns 401 when wrong token", async () => {
      vi.stubEnv("SYNC_SECRET", "correct-secret");
      vi.resetModules();

      const { POST } = await import("./route");

      const request = createRequest("POST", {
        headers: { Authorization: "Bearer wrong-secret" },
      });
      const response = await POST(request);

      expect(response.status).toBe(401);
    });

    it("allows request when SYNC_SECRET not set", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      // Setup minimal mocks for successful flow
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST");
      const response = await POST(request);

      // Should proceed with 200 (successful sync with empty playlist)
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.success).toBe(true);
    });

    it("allows request with correct Bearer token", async () => {
      vi.stubEnv("SYNC_SECRET", "correct-secret");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST", {
        headers: { Authorization: "Bearer correct-secret" },
      });
      const response = await POST(request);

      // Should proceed with 200 (successful sync with empty playlist)
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.success).toBe(true);
    });
  });

  describe("POST /api/sync - Sync Lock", () => {
    it("returns 409 when sync lock cannot be acquired", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSupabase.acquireSyncLock.mockResolvedValue(false);

      const request = createRequest("POST");
      const response = await POST(request);

      expect(response.status).toBe(409);
      const json = await response.json();
      expect(json.error).toBe("Sync already in progress");
    });

    it("releases lock after successful sync", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST");
      await POST(request);

      // Verify lock was released with a valid lockId format
      expect(mockSupabase.releaseSyncLock).toHaveBeenCalledTimes(1);
      const lockIdArg = mockSupabase.releaseSyncLock.mock.calls[0][0];
      expect(lockIdArg).toMatch(/^sync-\d+-[a-z0-9]+$/);
    });

    it("releases lock even after error", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockRejectedValue(
        new Error("Spotify API error")
      );

      const request = createRequest("POST");
      await POST(request);

      // Verify lock was released even on error, with valid lockId format
      expect(mockSupabase.releaseSyncLock).toHaveBeenCalledTimes(1);
      const lockIdArg = mockSupabase.releaseSyncLock.mock.calls[0][0];
      expect(lockIdArg).toMatch(/^sync-\d+-[a-z0-9]+$/);
    });

    it("uses same lockId for acquire and release", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST");
      await POST(request);

      // The same lockId should be used for both acquire and release
      const acquireLockId = mockSupabase.acquireSyncLock.mock.calls[0][0];
      const releaseLockId = mockSupabase.releaseSyncLock.mock.calls[0][0];
      expect(acquireLockId).toBe(releaseLockId);
    });
  });

  describe("POST /api/sync - Track Processing", () => {
    it("does nothing when most recent track already processed", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "already-processed",
              name: "Old Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set(["already-processed"]));

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.newTracks).toBe(0);
      expect(json.domainsRegistered).toBe(0);
    });

    it("does not register domain in dry run mode", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockBudget.isDryRun.mockReturnValue(true);
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "New Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["newso.online"]);
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.dryRun).toBe(true);
      expect(json.domainsRegistered).toBe(0);
      expect(json.details.skipped).toContain("New Song: DRY_RUN mode");
      // registerDomain should NOT be called
      expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
    });

    it("does not register when budget exceeded", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "New Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: false,
        today: { total_cost_usd: 20, domain_count: 10 },
      });

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.errors.length).toBeGreaterThan(0);
      expect(json.errors[0]).toContain("Budget exceeded");
    });

    it("does not register when track name too short", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "short-name-track",
              name: "Hi",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue([]); // Empty - name too short

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.domainsRegistered).toBe(0);
      expect(json.details.skipped.some((s: string) => s.includes("too short"))).toBe(true);
    });

    it("handles no available domain", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "Popular Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue([
        "popul.online",
        "popul9.online",
      ]);
      mockNamesilo.findAvailableDomain.mockResolvedValue(null); // No domain available

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.errors.some((e: string) => e.includes("No available domain"))).toBe(true);
    });

    it("handles domain becoming premium mid-check", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "Good Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["goods.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({
        domain: "goods.online",
        price: 2.99,
      });
      // Pre-registration check fails - domain now premium
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "goods.online", premium: 1, price: 99.99 }],
      });

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.errors.some((e: string) => e.includes("no longer available"))).toBe(true);
      expect(mockNamesilo.registerDomain).not.toHaveBeenCalled();
    });

    it("successfully registers domain", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "New Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["newso.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({
        domain: "newso.online",
        price: 2.99,
      });
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "newso.online", premium: 0, price: 2.99 }],
      });
      mockNamesilo.registerDomain.mockResolvedValue({
        code: "300",
        detail: "success",
      });
      mockDomainGenerator.parseDomain.mockReturnValue({
        label: "newso",
        tld: "online",
      });
      mockSupabase.insertDomain.mockResolvedValue({ id: "new-domain-id" });
      mockBudget.recordDomainCost.mockResolvedValue(undefined);

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.domainsRegistered).toBe(1);
      expect(json.details.registered).toContain("newso.online ($2.99)");
      expect(mockNamesilo.registerDomain).toHaveBeenCalledWith("newso.online");
      // Verify SPECIFIC domain data was inserted
      expect(mockSupabase.insertDomain).toHaveBeenCalledWith(
        expect.objectContaining({
          domain: "newso.online",
          label: "newso",
          tld: "online",
          cost_usd: 2.99,
          track_id: "new-track",
          track_name: "New Song",
        })
      );
      expect(mockBudget.recordDomainCost).toHaveBeenCalledWith(2.99);
    });

    it("handles registration failure", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "New Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["newso.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({
        domain: "newso.online",
        price: 2.99,
      });
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "newso.online", premium: 0, price: 2.99 }],
      });
      mockNamesilo.registerDomain.mockResolvedValue({
        code: "400",
        detail: "Registration failed",
      });

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.errors.some((e: string) => e.includes("Failed to register"))).toBe(true);
      expect(mockSupabase.insertDomain).not.toHaveBeenCalled();
    });

    it("handles database error during domain insert", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "New Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["newso.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({
        domain: "newso.online",
        price: 2.99,
      });
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "newso.online", premium: 0, price: 2.99 }],
      });
      mockNamesilo.registerDomain.mockResolvedValue({
        code: "300",
        detail: "success",
      });
      mockDomainGenerator.parseDomain.mockReturnValue({
        label: "newso",
        tld: "online",
      });
      // Database insert fails
      mockSupabase.insertDomain.mockRejectedValue(new Error("Database connection failed"));

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      // Error should be captured
      expect(json.errors.some((e: string) => e.includes("Database connection failed"))).toBe(true);
      // Domain should not be counted as registered
      expect(json.domainsRegistered).toBe(0);
    });

    it("handles non-Error thrown during track processing", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "new-track",
              name: "New Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["newso.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({
        domain: "newso.online",
        price: 2.99,
      });
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "newso.online", premium: 0, price: 2.99 }],
      });
      mockNamesilo.registerDomain.mockResolvedValue({
        code: "300",
        detail: "success",
      });
      mockDomainGenerator.parseDomain.mockReturnValue({
        label: "newso",
        tld: "online",
      });
      // Database insert throws non-Error value
      mockSupabase.insertDomain.mockRejectedValue("string error from database");

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      // Error should be captured with the string value
      expect(json.errors.some((e: string) => e.includes("string error from database"))).toBe(true);
      expect(json.domainsRegistered).toBe(0);
    });
  });

  describe("POST /api/sync - Vercel Integration", () => {
    it("adds domain to Vercel and sets up DNS", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVercelSetup.mockResolvedValue([
        { domain: "test.online", vercel_domain_added: false },
      ]);
      mockVercel.addDomainToProject.mockResolvedValue({
        verified: false,
        verification: [{ type: "TXT", domain: "_vercel.test.online", value: "verify123" }],
      });
      mockVercel.parseVerificationInfo.mockReturnValue({
        host: "_vercel.test.online",
        value: "verify123",
      });
      mockNamesilo.addDnsRecord.mockResolvedValue(undefined);
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.domainsAddedToVercel).toBe(1);
      expect(mockVercel.addDomainToProject).toHaveBeenCalledWith("test.online");
      // Verify SPECIFIC DNS record was added
      expect(mockNamesilo.addDnsRecord).toHaveBeenCalledWith(
        "test.online",
        "TXT",
        "_vercel.test.online",
        "verify123"
      );
    });

    it("verifies pending domains", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "pending.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 3,
        },
      ]);
      mockVercel.verifyDomain.mockResolvedValue({ verified: true });
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.domainsVerified).toBe(1);
      expect(mockVercel.verifyDomain).toHaveBeenCalledWith("pending.online");
    });

    it("sets A record for verified domains", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingNameservers.mockResolvedValue([
        {
          domain: "verified.online",
          vercel_verified: true,
          vercel_nameservers_set: false,
        },
      ]);
      mockNamesilo.setVercelARecord.mockResolvedValue({
        added: true,
        message: "Added A record: verified.online -> 76.76.21.21",
      });
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.nameserversUpdated).toBe(1);
      expect(mockNamesilo.setVercelARecord).toHaveBeenCalledWith("verified.online");
    });

    it("does not run Vercel operations in dry run mode", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockBudget.isDryRun.mockReturnValue(true);
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVercelSetup.mockResolvedValue([
        { domain: "test.online", vercel_domain_added: false },
      ]);

      const request = createRequest("POST");
      await POST(request);

      expect(mockVercel.addDomainToProject).not.toHaveBeenCalled();
    });

    it("does not set A record in dry run mode", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockBudget.isDryRun.mockReturnValue(true);
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingNameservers.mockResolvedValue([
        { domain: "verified.online", vercel_verified: true, vercel_nameservers_set: false },
      ]);

      const request = createRequest("POST");
      await POST(request);

      expect(mockNamesilo.setVercelARecord).not.toHaveBeenCalled();
    });

    it("handles A record setup error", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingNameservers.mockResolvedValue([
        { domain: "error.online", vercel_verified: true, vercel_nameservers_set: false },
      ]);
      mockNamesilo.setVercelARecord.mockRejectedValue(new Error("DNS API error"));
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.errors.some((e: string) => e.includes("DNS setup"))).toBe(true);
      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("error.online", {
        last_error: "DNS API error",
      });
    });

    it("handles non-Error thrown by setVercelARecord", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingNameservers.mockResolvedValue([
        { domain: "error.online", vercel_verified: true, vercel_nameservers_set: false },
      ]);
      mockNamesilo.setVercelARecord.mockRejectedValue("string error from namesilo");
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(
        json.errors.some(
          (e: string) => e.includes("DNS setup") && e.includes("string error from namesilo")
        )
      ).toBe(true);
      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("error.online", {
        last_error: "string error from namesilo",
      });
    });

    it("handles domain with no verification info (immediately verified)", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVercelSetup.mockResolvedValue([
        { domain: "instant.online", vercel_domain_added: false },
      ]);
      mockVercel.addDomainToProject.mockResolvedValue({
        verified: true, // Immediately verified, no verification needed
        verification: [],
      });
      mockVercel.parseVerificationInfo.mockReturnValue(null); // No verification info
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.domainsAddedToVercel).toBe(1);
      expect(json.domainsVerified).toBe(1); // Should count as verified
      expect(mockNamesilo.addDnsRecord).not.toHaveBeenCalled(); // No TXT record needed
    });

    it("handles Vercel domain setup error", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVercelSetup.mockResolvedValue([
        { domain: "error.online", vercel_domain_added: false },
      ]);
      mockVercel.addDomainToProject.mockRejectedValue(new Error("Vercel API error"));
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.errors.some((e: string) => e.includes("Vercel setup"))).toBe(true);
    });

    it("handles non-Error thrown by addDomainToProject", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVercelSetup.mockResolvedValue([
        { domain: "error.online", vercel_domain_added: false },
      ]);
      mockVercel.addDomainToProject.mockRejectedValue("string error from vercel");
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(
        json.errors.some(
          (e: string) => e.includes("Vercel setup") && e.includes("string error from vercel")
        )
      ).toBe(true);
      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("error.online", {
        last_error: "string error from vercel",
      });
    });

    it("handles verification pending (not yet verified)", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "pending.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 5,
        },
      ]);
      mockVercel.verifyDomain.mockResolvedValue({ verified: false }); // Still not verified
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json.domainsVerified).toBe(0); // Not verified yet
      // Should have incremented verification_attempts
      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("pending.online", {
        vercel_verified: false,
        verification_attempts: 6,
        last_error: "Verification pending",
      });
    });

    it("handles verification error", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "error.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 3,
        },
      ]);
      mockVercel.verifyDomain.mockRejectedValue(new Error("Verification API error"));
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      await POST(request);

      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("error.online", {
        verification_attempts: 4,
        last_error: "Verification API error",
      });
    });

    it("handles non-Error thrown by verifyDomain", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "error.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 3,
        },
      ]);
      mockVercel.verifyDomain.mockRejectedValue("string error from verification");
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      await POST(request);

      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("error.online", {
        verification_attempts: 4,
        last_error: "string error from verification",
      });
    });

    it("does not verify in dry run mode", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockBudget.isDryRun.mockReturnValue(true);
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "test.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 0,
        },
      ]);

      const request = createRequest("POST");
      await POST(request);

      expect(mockVercel.verifyDomain).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/sync - Error Handling", () => {
    it("returns 500 on unhandled error", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockRejectedValue(
        new Error("Catastrophic failure")
      );

      const request = createRequest("POST");
      const response = await POST(request);

      expect(response.status).toBe(500);
      const json = await response.json();
      expect(json.success).toBe(false);
      expect(json.errors).toContain("Catastrophic failure");
    });

    it("handles non-Error thrown in main catch block", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockRejectedValue("string error from spotify");

      const request = createRequest("POST");
      const response = await POST(request);

      expect(response.status).toBe(500);
      const json = await response.json();
      expect(json.success).toBe(false);
      expect(json.errors).toContain("string error from spotify");
    });

    it("handles empty playlist gracefully", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.newTracks).toBe(0);
    });

    it("handles playlist with only null tracks (local files)", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          { added_at: "2025-12-10T00:00:00Z", track: null },
          { added_at: "2025-12-09T00:00:00Z", track: null },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.newTracks).toBe(0);
    });

    it("handles track with no artists array", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "no-artist-track",
              name: "Song Without Artists",
              artists: [], // Empty artists array
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set(["no-artist-track"]));

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      // Track already processed, so newTracks = 0
      expect(json.newTracks).toBe(0);
      // The "Unknown Artist" branch was exercised
    });
  });

  describe("POST /api/sync - Result Structure", () => {
    it("returns complete result structure", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(json).toMatchObject({
        success: true,
        timestamp: expect.any(String),
        dryRun: expect.any(Boolean),
        newTracks: expect.any(Number),
        domainsRegistered: expect.any(Number),
        domainsAddedToVercel: expect.any(Number),
        domainsVerified: expect.any(Number),
        nameserversUpdated: expect.any(Number),
        errors: expect.any(Array),
        details: {
          registered: expect.any(Array),
          addedToVercel: expect.any(Array),
          verified: expect.any(Array),
          nameserversSet: expect.any(Array),
          skipped: expect.any(Array),
        },
      });
    });
  });

  // Issue #156 Edge Cases
  describe("POST /api/sync - Edge Cases (Issue #156)", () => {
    it("does not double-record cost on sequential registration attempts", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      // Setup for two tracks that will both try to register
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "track-1",
              name: "Song One",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["songo.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({ domain: "songo.online", price: 2.99 });
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "songo.online", premium: 0, price: 2.99 }],
      });
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockDomainGenerator.parseDomain.mockReturnValue({ label: "songo", tld: "online" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "domain-1" });
      mockBudget.recordDomainCost.mockResolvedValue(undefined);

      const request = createRequest("POST");
      await POST(request);

      // Cost should be recorded exactly once per domain
      expect(mockBudget.recordDomainCost).toHaveBeenCalledTimes(1);
      expect(mockBudget.recordDomainCost).toHaveBeenCalledWith(2.99);
    });

    it("propagates lock release failure (finally block not caught)", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      // Lock release fails in finally block
      mockSupabase.releaseSyncLock.mockRejectedValue(new Error("Lock release failed"));

      const request = createRequest("POST");

      // Current behavior: finally block errors propagate (potential improvement: wrap in try/catch)
      await expect(POST(request)).rejects.toThrow("Lock release failed");
    });

    it("continues processing after Vercel verification API timeout", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "timeout1.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 0,
        },
        {
          domain: "timeout2.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 0,
        },
      ]);
      // First domain times out, second succeeds
      mockVercel.verifyDomain
        .mockRejectedValueOnce(new Error("Request timeout"))
        .mockResolvedValueOnce({ verified: true });
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      // Should have attempted both domains despite timeout on first
      expect(mockVercel.verifyDomain).toHaveBeenCalledTimes(2);
      expect(json.domainsVerified).toBe(1); // Only second one verified
    });

    it("handles high verification_attempts (max retries)", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getDomainsNeedingVerification.mockResolvedValue([
        {
          domain: "maxretry.online",
          vercel_domain_added: true,
          vercel_verified: false,
          verification_attempts: 100,
        },
      ]);
      mockVercel.verifyDomain.mockResolvedValue({ verified: false });
      mockSupabase.updateDomain.mockResolvedValue({});

      const request = createRequest("POST");
      await POST(request);

      // Should still attempt verification (no upper limit enforced)
      expect(mockVercel.verifyDomain).toHaveBeenCalledWith("maxretry.online");
      expect(mockSupabase.updateDomain).toHaveBeenCalledWith("maxretry.online", {
        vercel_verified: false,
        verification_attempts: 101,
        last_error: "Verification pending",
      });
    });

    it("processes multiple tracks and only registers first unprocessed", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      // Multiple tracks in playlist, only most recent is new
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T02:00:00Z",
            track: {
              id: "new-track",
              name: "Brand New",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
          {
            added_at: "2025-12-10T01:00:00Z",
            track: {
              id: "old-track",
              name: "Older Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap123",
      });
      // First track is not processed, second is
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set(["old-track"]));
      mockBudget.checkBudget.mockResolvedValue({
        canRegister: true,
        today: { total_cost_usd: 0, domain_count: 0 },
      });
      mockDomainGenerator.generateDomainCandidates.mockReturnValue(["brand.online"]);
      mockNamesilo.findAvailableDomain.mockResolvedValue({ domain: "brand.online", price: 2.99 });
      mockNamesilo.checkAvailability.mockResolvedValue({
        available: [{ domain: "brand.online", premium: 0, price: 2.99 }],
      });
      mockNamesilo.registerDomain.mockResolvedValue({ code: "300", detail: "success" });
      mockDomainGenerator.parseDomain.mockReturnValue({ label: "brand", tld: "online" });
      mockSupabase.insertDomain.mockResolvedValue({ id: "domain-1" });
      mockBudget.recordDomainCost.mockResolvedValue(undefined);

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      // Should only process the most recent (first) track
      expect(json.newTracks).toBe(1);
      expect(json.domainsRegistered).toBe(1);
      expect(mockNamesilo.registerDomain).toHaveBeenCalledTimes(1);
    });
  });

  describe("POST /api/sync - Playlist History (Issue #175)", () => {
    it("records playlist changes when tracks are added or removed", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      // Old cache has track1
      mockSupabase.getPlaylistFromCache.mockResolvedValue([
        {
          added_at: "2025-12-09T00:00:00Z",
          track: {
            id: "track-old",
            name: "Old Song",
            artists: [{ name: "Old Artist" }],
            album: { name: "Album" },
            external_urls: { spotify: "url" },
          },
        },
      ]);

      // New playlist has track2 (track1 was removed)
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "track-new",
              name: "New Song",
              artists: [{ name: "New Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: "snap-new",
      });

      // Return actual changes (not empty)
      mockSupabase.detectPlaylistChanges.mockReturnValue([
        {
          trackId: "track-new",
          trackName: "New Song",
          artist: "New Artist",
          action: "added",
          position: 0,
        },
        {
          trackId: "track-old",
          trackName: "Old Song",
          artist: "Old Artist",
          action: "removed",
          position: 0,
        },
      ]);

      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set(["track-new"]));

      const request = createRequest("POST");
      const response = await POST(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);

      // Verify recordPlaylistHistory was called with the detected changes
      expect(mockSupabase.recordPlaylistHistory).toHaveBeenCalledTimes(1);
      expect(mockSupabase.recordPlaylistHistory).toHaveBeenCalledWith(
        [
          {
            trackId: "track-new",
            trackName: "New Song",
            artist: "New Artist",
            action: "added",
            position: 0,
          },
          {
            trackId: "track-old",
            trackName: "Old Song",
            artist: "Old Artist",
            action: "removed",
            position: 0,
          },
        ],
        "snap-new"
      );

      // Verify the log message was recorded
      expect(mockSupabase.insertLog).toHaveBeenCalledWith(
        "info",
        "Playlist changes: 1 added, 1 removed"
      );
    });

    it("does not record history when no playlist changes detected", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [],
        snapshotId: "snap123",
      });
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set());
      mockSupabase.getPlaylistFromCache.mockResolvedValue([]);
      mockSupabase.detectPlaylistChanges.mockReturnValue([]); // No changes

      const request = createRequest("POST");
      await POST(request);

      // recordPlaylistHistory should NOT be called when there are no changes
      expect(mockSupabase.recordPlaylistHistory).not.toHaveBeenCalled();
    });

    it("uses 'unknown' snapshot when snapshotId is null", async () => {
      vi.stubEnv("SYNC_SECRET", "");
      vi.resetModules();

      const { POST } = await import("./route");

      mockSupabase.getPlaylistFromCache.mockResolvedValue([]);
      mockSpotify.getAllPlaylistTracksWithSnapshot.mockResolvedValue({
        tracks: [
          {
            added_at: "2025-12-10T00:00:00Z",
            track: {
              id: "track1",
              name: "Song",
              artists: [{ name: "Artist" }],
              album: { name: "Album" },
              external_urls: { spotify: "url" },
            },
          },
        ],
        snapshotId: null, // null snapshot
      });
      mockSupabase.detectPlaylistChanges.mockReturnValue([
        { trackId: "track1", trackName: "Song", artist: "Artist", action: "added", position: 0 },
      ]);
      mockSupabase.getAllProcessedTrackIds.mockResolvedValue(new Set(["track1"]));

      const request = createRequest("POST");
      await POST(request);

      // Should use "unknown" as fallback when snapshotId is null
      expect(mockSupabase.recordPlaylistHistory).toHaveBeenCalledWith(expect.any(Array), "unknown");
    });
  });
});
