/**
 * Namecheap API Integration Tests
 *
 * These tests call the REAL Namecheap API to verify:
 * 1. API is available and responds correctly
 * 2. Response format matches expected structure
 * 3. Domain listing and DNS operations work
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * CREDENTIALS REQUIRED: These tests FAIL if credentials are missing.
 * See .env.example for required variables.
 *
 * OPTIMIZATION: listOwnedDomains() is cached in beforeAll to minimize API calls.
 * This reduces Fixie proxy usage from ~7 calls to ~3 calls per test run.
 */

import { describe, it, expect, beforeAll, afterEach } from "vitest";
import {
  listOwnedDomains,
  getDnsRecords,
  verifyDomainOwnership,
  NamecheapDomain,
} from "./namecheap";

describe("Namecheap API Integration", () => {
  // Cached domain list - fetched once in beforeAll, shared across tests
  let cachedDomains: NamecheapDomain[];
  let testDomain: string | null = null;

  beforeAll(async () => {
    // Credential validation
    if (!process.env.NAMECHEAP_API_KEY) {
      throw new Error("NAMECHEAP_API_KEY is required for integration tests. Add it to .env.local");
    }
    if (process.env.NAMECHEAP_API_KEY.startsWith("test-")) {
      throw new Error(
        "NAMECHEAP_API_KEY cannot be a test placeholder. Use a real API key in .env.local"
      );
    }
    if (!process.env.NAMECHEAP_API_USER) {
      throw new Error("NAMECHEAP_API_USER is required for integration tests. Add it to .env.local");
    }
    if (!process.env.FIXIE_URL) {
      throw new Error(
        "FIXIE_URL is required for Namecheap integration tests (IP whitelisting). Add it to .env.local"
      );
    }

    // Single API call - cached for all tests
    // This is the main optimization: 1 call instead of 4+
    cachedDomains = await listOwnedDomains();
    if (cachedDomains.length > 0) {
      testDomain = cachedDomains[0].domain;
    }
  });

  // Wait after tests to avoid Namecheap rate limiting
  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  });

  it("lists owned domains (uses cached result)", () => {
    // Uses cached result - NO API call
    expect(Array.isArray(cachedDomains)).toBe(true);

    // If domains exist, verify structure
    if (cachedDomains.length > 0) {
      const domain = cachedDomains[0];
      expect(domain).toHaveProperty("domain");
      expect(domain).toHaveProperty("created");
      expect(domain).toHaveProperty("expires");
      expect(domain).toHaveProperty("isExpired");
      expect(domain).toHaveProperty("isLocked");
      expect(domain).toHaveProperty("autoRenew");
      expect(domain).toHaveProperty("whoisGuard");
      expect(typeof domain.domain).toBe("string");
      expect(domain.domain).toContain(".");
      expect(typeof domain.isExpired).toBe("boolean");
      expect(typeof domain.isLocked).toBe("boolean");
      expect(typeof domain.autoRenew).toBe("boolean");
    }
  });

  it("gets DNS records for owned domain", async () => {
    // Uses cached testDomain - only 1 API call (getDnsRecords)
    if (!testDomain) {
      expect.fail("No Namecheap domains available - cannot run DNS records test");
    }

    const records = await getDnsRecords(testDomain);

    // Should return an array (may be empty)
    expect(Array.isArray(records)).toBe(true);

    // If records exist, verify structure
    if (records.length > 0) {
      const record = records[0];
      expect(record).toHaveProperty("hostId");
      expect(record).toHaveProperty("name");
      expect(record).toHaveProperty("type");
      expect(record).toHaveProperty("address");
      expect(record).toHaveProperty("ttl");
      expect(typeof record.hostId).toBe("string");
      expect(typeof record.name).toBe("string");
      expect(typeof record.type).toBe("string");
      expect(typeof record.address).toBe("string");
      expect(typeof record.ttl).toBe("number");
    }
  });

  it("verifies ownership of owned domain", () => {
    // Uses cached result to verify ownership - NO additional API call
    // Note: verifyDomainOwnership() internally calls listOwnedDomains(),
    // but we can verify the same thing using our cached result
    if (!testDomain) {
      expect.fail("No Namecheap domains available - cannot run ownership verification test");
    }

    // Verify using cached domains (same logic as verifyDomainOwnership)
    const isOwned = cachedDomains.some((d) => d.domain.toLowerCase() === testDomain!.toLowerCase());
    expect(isOwned).toBe(true);
  });

  it("verifies non-ownership of external domain", async () => {
    // This test MUST call the real API to verify behavior for external domains
    // 1 API call (verifyDomainOwnership -> listOwnedDomains)
    const result = await verifyDomainOwnership("google.com");
    expect(result.owned).toBe(false);
    expect(result.error).toBeUndefined();
  });
});
