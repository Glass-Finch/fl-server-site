/**
 * Supabase API Integration Tests
 *
 * These tests call the REAL Supabase API to verify:
 * 1. Connection works with credentials
 * 2. Read operations return expected structure
 * 3. Tables exist and are queryable
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * CREDENTIALS REQUIRED: These tests FAIL if credentials are missing.
 * See .env.example for required variables.
 */

import { describe, it, expect, beforeAll, afterEach } from "vitest";
import {
  getAllDomains,
  getSyncState,
  getPlaylistFromCache,
  getRecentLogs,
  getTodaySpend,
} from "./supabase";

describe("Supabase API Integration", () => {
  beforeAll(() => {
    if (!process.env.SUPABASE_URL) {
      throw new Error("SUPABASE_URL is required for integration tests. Add it to .env.local");
    }
    if (process.env.SUPABASE_URL.includes("test.supabase.co")) {
      throw new Error("SUPABASE_URL cannot be a test placeholder. Use a real URL in .env.local");
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        "SUPABASE_SERVICE_ROLE_KEY is required for integration tests. Add it to .env.local"
      );
    }
    if (process.env.SUPABASE_SERVICE_ROLE_KEY.startsWith("test-")) {
      throw new Error(
        "SUPABASE_SERVICE_ROLE_KEY cannot be a test placeholder. Use a real key in .env.local"
      );
    }
  });

  // Rate limit protection: Add delay between tests
  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  });

  it("fetches all domains", async () => {
    const domains = await getAllDomains();

    // Should return an array (may be empty)
    expect(Array.isArray(domains)).toBe(true);

    // If domains exist, verify structure
    if (domains.length > 0) {
      const domain = domains[0];
      expect(domain).toHaveProperty("domain");
      expect(domain).toHaveProperty("track_id");
      expect(domain).toHaveProperty("created_at");
      expect(domain).toHaveProperty("vercel_verified");
      expect(typeof domain.domain).toBe("string");
    }
  });

  it("fetches sync state", async () => {
    const state = await getSyncState();

    // May be null if never synced, but if exists should have structure
    if (state) {
      expect(state).toHaveProperty("last_sync_at");
      expect(state).toHaveProperty("last_snapshot_id");
    }
  });

  it("fetches playlist cache", async () => {
    const tracks = await getPlaylistFromCache();

    // Should return an array (may be empty)
    expect(Array.isArray(tracks)).toBe(true);

    // If tracks exist, verify structure
    if (tracks.length > 0) {
      const item = tracks[0];
      expect(item).toHaveProperty("added_at");
      expect(typeof item.added_at).toBe("string");
      // track can be null (local files)
      if (item.track) {
        expect(item.track).toHaveProperty("id");
        expect(item.track).toHaveProperty("name");
      }
    }
  });

  it("fetches recent logs", async () => {
    const logs = await getRecentLogs(10);

    // Should return an array (may be empty)
    expect(Array.isArray(logs)).toBe(true);

    // If logs exist, verify structure
    if (logs.length > 0) {
      const log = logs[0];
      expect(log).toHaveProperty("level");
      expect(log).toHaveProperty("message");
      expect(log).toHaveProperty("timestamp");
      expect(["info", "warn", "error", "success"]).toContain(log.level);
    }
  });

  it("fetches today's spend", async () => {
    const spend = await getTodaySpend();

    // Should return spend object
    expect(spend).toHaveProperty("total_cost_usd");
    expect(spend).toHaveProperty("domain_count");
    expect(typeof spend.total_cost_usd).toBe("number");
    expect(typeof spend.domain_count).toBe("number");
    expect(spend.total_cost_usd).toBeGreaterThanOrEqual(0);
    expect(spend.domain_count).toBeGreaterThanOrEqual(0);
  });
});
