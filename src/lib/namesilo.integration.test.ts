/**
 * NameSilo API Integration Tests
 *
 * These tests call the REAL NameSilo API to verify:
 * 1. API is available and responds correctly
 * 2. Response format matches expected structure
 * 3. Availability checking works
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * NOTE: These tests require NAMESILO_API_KEY env var.
 */

import { describe, it, expect, afterEach } from "vitest";
import { checkAvailability, listOwnedDomains } from "./namesilo";

// Skip if no real API key (CI now has real credentials)
const hasRealApiKey =
  !!process.env.NAMESILO_API_KEY && !process.env.NAMESILO_API_KEY.startsWith("test-");
const shouldRun = hasRealApiKey;

describe.skipIf(!shouldRun)("NameSilo API Integration", () => {
  // Wait after tests to avoid NameSilo rate limiting (error 210)
  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  });

  it("checks availability for known unavailable domain", async () => {
    // google.com is definitely taken
    const result = await checkAvailability(["google.com"]);

    expect(result).toHaveProperty("available");
    expect(result).toHaveProperty("unavailable");
    expect(Array.isArray(result.available)).toBe(true);
    expect(Array.isArray(result.unavailable)).toBe(true);

    // google.com should be unavailable
    expect(result.unavailable).toContain("google.com");
  });

  it("checks availability for likely available domain", async () => {
    // Generate a random domain that's unlikely to exist
    const randomDomain = `test${Date.now()}xyz.online`;
    const result = await checkAvailability([randomDomain]);

    expect(result).toHaveProperty("available");
    expect(result).toHaveProperty("unavailable");

    // Random .online domain should likely be available
    // (If it's taken, that's fine - the test verifies API structure)
    if (result.available.length > 0) {
      const domain = result.available[0];
      expect(domain).toHaveProperty("domain");
      expect(domain).toHaveProperty("price");
      expect(typeof domain.price).toBe("number");
      expect(domain.price).toBeGreaterThan(0);
    }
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
      expect(typeof domain.domain).toBe("string");
      expect(domain.domain).toContain(".");
    }
  });

  it("handles multiple domains in single check", async () => {
    const domains = ["google.com", "facebook.com", "amazon.com"];
    const result = await checkAvailability(domains);

    // All should be unavailable (major brands)
    expect(result.unavailable.length).toBe(3);
    expect(result.unavailable).toContain("google.com");
    expect(result.unavailable).toContain("facebook.com");
    expect(result.unavailable).toContain("amazon.com");
  });
});
