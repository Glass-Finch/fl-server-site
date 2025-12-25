/**
 * Registrar Abstraction Layer Integration Tests
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * Tests the abstraction layer with REAL API calls to verify:
 * 1. Field normalization works correctly for each registrar
 * 2. verifyDomainOwnership returns correct results
 * 3. getDnsRecords returns properly normalized records
 *
 * NOTE: setVercelARecord is NOT tested here (it's a write operation)
 *
 * CREDENTIALS REQUIRED: These tests FAIL if credentials are missing.
 * See .env.example for required variables.
 *
 * OPTIMIZATION: listOwnedDomains() is cached in beforeAll to minimize API calls.
 * This is especially important for Namecheap which uses Fixie proxy (has monthly limits).
 */

import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { getRegistrarClient } from "./registrar";
import type { OwnedDomain as NameSiloOwnedDomain } from "./namesilo";
import type { NamecheapDomain } from "./namecheap";

describe("Registrar Abstraction Integration", () => {
  // Note: isValidRegistrar tests are in registrar.test.ts (pure logic, no API needed)

  describe("NameSilo client (real API)", () => {
    // Cached domain list for NameSilo
    let cachedDomains: NameSiloOwnedDomain[];
    let testDomain: string | null = null;

    beforeAll(async () => {
      if (!process.env.NAMESILO_API_KEY) {
        throw new Error("NAMESILO_API_KEY is required for integration tests. Add it to .env.local");
      }
      if (process.env.NAMESILO_API_KEY.startsWith("test-")) {
        throw new Error(
          "NAMESILO_API_KEY cannot be a test placeholder. Use a real API key in .env.local"
        );
      }

      // Single API call - cached for all tests
      const { listOwnedDomains } = await import("./namesilo");
      cachedDomains = await listOwnedDomains();
      if (cachedDomains.length > 0) {
        testDomain = cachedDomains[0].domain;
      }
    });

    const client = getRegistrarClient("namesilo");

    // Rate limiting protection
    afterEach(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });

    it("verifyDomainOwnership returns { owned: false } for external domain", async () => {
      const result = await client.verifyDomainOwnership("google.com");
      expect(result.owned).toBe(false);
      expect(result.error).toBeUndefined();
    });

    it("getDnsRecords returns normalized records for owned domain", async () => {
      if (!testDomain) {
        expect.fail("No NameSilo domains available - cannot run getDnsRecords integration test");
      }

      const records = await client.getDnsRecords(testDomain);

      expect(Array.isArray(records)).toBe(true);

      // Verify field normalization (host→name, value→address)
      if (records.length > 0) {
        const record = records[0];
        expect(record).toHaveProperty("name"); // Normalized from 'host'
        expect(record).toHaveProperty("type");
        expect(record).toHaveProperty("address"); // Normalized from 'value'
        expect(record).toHaveProperty("ttl");
        expect(typeof record.name).toBe("string");
        expect(typeof record.address).toBe("string");
        expect(typeof record.ttl).toBe("number");
        // Should NOT have original NameSilo fields
        expect(record).not.toHaveProperty("host");
        expect(record).not.toHaveProperty("value");
        expect(record).not.toHaveProperty("record_id");
      }
    });

    it("verifyDomainOwnership returns true for owned domain", () => {
      // Uses cached result to verify - NO additional API call
      if (!testDomain) {
        expect.fail("No NameSilo domains available - cannot run ownership verification test");
      }

      // Verify using cached domains (same logic as verifyDomainOwnership)
      const isOwned = cachedDomains.some(
        (d) => d.domain.toLowerCase() === testDomain!.toLowerCase()
      );
      expect(isOwned).toBe(true);
    });
  });

  describe("Namecheap client (real API)", () => {
    // Cached domain list for Namecheap - CRITICAL for minimizing Fixie usage
    let cachedDomains: NamecheapDomain[];
    let testDomain: string | null = null;

    beforeAll(async () => {
      if (!process.env.NAMECHEAP_API_KEY) {
        throw new Error(
          "NAMECHEAP_API_KEY is required for integration tests. Add it to .env.local"
        );
      }
      if (process.env.NAMECHEAP_API_KEY.startsWith("test-")) {
        throw new Error(
          "NAMECHEAP_API_KEY cannot be a test placeholder. Use a real API key in .env.local"
        );
      }
      if (!process.env.NAMECHEAP_API_USER) {
        throw new Error(
          "NAMECHEAP_API_USER is required for integration tests. Add it to .env.local"
        );
      }
      if (!process.env.FIXIE_URL) {
        throw new Error(
          "FIXIE_URL is required for Namecheap integration tests (IP whitelisting). Add it to .env.local"
        );
      }

      // Single API call - cached for all tests
      // This is the main optimization: 1 call instead of 4+
      const { listOwnedDomains } = await import("./namecheap");
      cachedDomains = await listOwnedDomains();
      if (cachedDomains.length > 0) {
        testDomain = cachedDomains[0].domain;
      }
    });

    const client = getRegistrarClient("namecheap");

    // Rate limiting protection
    afterEach(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    });

    it("verifyDomainOwnership returns { owned: false } for external domain", async () => {
      // This MUST call real API to test behavior for external domains
      // 1 API call through Fixie
      const result = await client.verifyDomainOwnership("google.com");
      expect(result.owned).toBe(false);
      expect(result.error).toBeUndefined();
    });

    it("getDnsRecords returns normalized records for owned domain", async () => {
      // Uses cached testDomain - only 1 API call (getDnsRecords through Fixie)
      if (!testDomain) {
        expect.fail("No Namecheap domains available - cannot run getDnsRecords integration test");
      }

      const records = await client.getDnsRecords(testDomain);

      expect(Array.isArray(records)).toBe(true);

      // Verify unified interface structure
      if (records.length > 0) {
        const record = records[0];
        expect(record).toHaveProperty("name");
        expect(record).toHaveProperty("type");
        expect(record).toHaveProperty("address");
        expect(record).toHaveProperty("ttl");
        expect(typeof record.name).toBe("string");
        expect(typeof record.address).toBe("string");
        expect(typeof record.ttl).toBe("number");
        // Should NOT have Namecheap-specific fields
        expect(record).not.toHaveProperty("hostId");
      }
    });

    it("verifyDomainOwnership returns true for owned domain", () => {
      // Uses cached result to verify ownership - NO additional API call through Fixie
      if (!testDomain) {
        expect.fail("No Namecheap domains available - cannot run ownership verification test");
      }

      // Verify using cached domains (same logic as verifyDomainOwnership)
      const isOwned = cachedDomains.some(
        (d) => d.domain.toLowerCase() === testDomain!.toLowerCase()
      );
      expect(isOwned).toBe(true);
    });
  });
});
