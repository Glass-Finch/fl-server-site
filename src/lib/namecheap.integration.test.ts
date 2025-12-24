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
 * NOTE: These tests require:
 * - NAMECHEAP_API_KEY
 * - NAMECHEAP_API_USER
 * - NAMECHEAP_CLIENT_IP
 * - FIXIE_URL (static IP proxy for IP whitelisting)
 */

import { describe, it, expect, afterEach } from "vitest";
import { listOwnedDomains, getDnsRecords, verifyDomainOwnership } from "./namecheap";

// Skip if no real API credentials (needs proxy for IP whitelisting)
const hasRealApiKey =
  !!process.env.NAMECHEAP_API_KEY &&
  !process.env.NAMECHEAP_API_KEY.startsWith("test-") &&
  !!process.env.NAMECHEAP_API_USER &&
  !!process.env.FIXIE_URL;

const shouldRun = hasRealApiKey;

describe.skipIf(!shouldRun)("Namecheap API Integration", () => {
  // Wait after tests to avoid Namecheap rate limiting
  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  });

  it("lists owned domains", async () => {
    const result = await listOwnedDomains();

    // Should return an array (may be empty if no domains)
    expect(Array.isArray(result)).toBe(true);

    // If domains exist, verify structure
    if (result.length > 0) {
      const domain = result[0];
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
    // First get list of owned domains
    const domains = await listOwnedDomains();

    // Skip if no domains owned
    if (domains.length === 0) {
      console.log("No domains owned, skipping DNS records test");
      return;
    }

    const testDomain = domains[0].domain;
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

  it("verifies ownership of owned domain", async () => {
    // First get list of owned domains
    const domains = await listOwnedDomains();

    // Skip if no domains owned
    if (domains.length === 0) {
      console.log("No domains owned, skipping ownership verification test");
      return;
    }

    const testDomain = domains[0].domain;
    const isOwned = await verifyDomainOwnership(testDomain);

    expect(isOwned).toBe(true);
  });

  it("verifies non-ownership of external domain", async () => {
    // google.com is definitely not owned by us
    const isOwned = await verifyDomainOwnership("google.com");

    expect(isOwned).toBe(false);
  });
});
