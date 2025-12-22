/**
 * Domain Validation Tests
 *
 * Tests for domain-validation.ts utilities
 */

import { describe, it, expect } from "vitest";
import {
  validateDomainLabel,
  validateDomain,
  parseDomainInput,
  getAutocompleteSuggestion,
} from "./domain-validation";

describe("validateDomainLabel", () => {
  describe("valid labels", () => {
    it("accepts 3-character label", () => {
      const result = validateDomainLabel("abc");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("abc");
      expect(result.label).toBe("abc");
    });

    it("accepts 63-character label", () => {
      const label = "a".repeat(63);
      const result = validateDomainLabel(label);
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe(label);
    });

    it("accepts alphanumeric labels", () => {
      const result = validateDomainLabel("music123");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("music123");
    });

    it("accepts labels with hyphens in middle", () => {
      const result = validateDomainLabel("cool-domain");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("cool-domain");
    });

    it("normalizes uppercase to lowercase", () => {
      const result = validateDomainLabel("CoolDomain");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("cooldomain");
    });

    it("trims whitespace", () => {
      const result = validateDomainLabel("  domain  ");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("domain");
    });
  });

  describe("invalid labels", () => {
    it("rejects labels shorter than 3 characters", () => {
      const result = validateDomainLabel("ab");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain must be at least 3 characters");
    });

    it("rejects labels longer than 63 characters", () => {
      const label = "a".repeat(64);
      const result = validateDomainLabel(label);
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain must be at most 63 characters");
    });

    it("rejects labels with special characters", () => {
      const result = validateDomainLabel("cool_domain");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain can only contain letters, numbers, and hyphens");
    });

    it("rejects labels with spaces", () => {
      const result = validateDomainLabel("cool domain");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain can only contain letters, numbers, and hyphens");
    });

    it("rejects labels starting with hyphen", () => {
      const result = validateDomainLabel("-domain");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain cannot start or end with a hyphen");
    });

    it("rejects labels ending with hyphen", () => {
      const result = validateDomainLabel("domain-");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain cannot start or end with a hyphen");
    });

    it("rejects reserved names", () => {
      const reserved = ["www", "mail", "ftp", "admin", "localhost", "test"];
      reserved.forEach((name) => {
        const result = validateDomainLabel(name);
        expect(result.valid).toBe(false);
        expect(result.error).toBe(`"${name}" is a reserved name`);
      });
    });
  });
});

describe("validateDomain", () => {
  describe("valid domains", () => {
    it("adds default TLD when none provided", () => {
      const result = validateDomain("cooldomain");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("cooldomain.online");
      expect(result.label).toBe("cooldomain");
      expect(result.tld).toBe("online");
    });

    it("accepts valid domain with .online TLD", () => {
      const result = validateDomain("cooldomain.online");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("cooldomain.online");
      expect(result.label).toBe("cooldomain");
      expect(result.tld).toBe("online");
    });

    it("normalizes domain to lowercase", () => {
      const result = validateDomain("CoolDomain.Online");
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("cooldomain.online");
    });

    it("accepts custom allowed TLDs", () => {
      const result = validateDomain("mydomain.xyz", ["xyz", "com"]);
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe("mydomain.xyz");
      expect(result.tld).toBe("xyz");
    });
  });

  describe("invalid domains", () => {
    it("rejects unsupported TLD", () => {
      const result = validateDomain("example.xyz");
      expect(result.valid).toBe(false);
      expect(result.error).toContain('TLD ".xyz" is not supported');
    });

    it("rejects domain with too many dots", () => {
      const result = validateDomain("sub.domain.online");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Invalid domain format");
    });

    it("propagates label validation errors", () => {
      const result = validateDomain("ab");
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Domain must be at least 3 characters");
    });

    it("rejects reserved labels with TLD", () => {
      const result = validateDomain("www.online");
      expect(result.valid).toBe(false);
      expect(result.error).toBe('"www" is a reserved name');
    });
  });
});

describe("parseDomainInput", () => {
  it("parses domain without TLD", () => {
    const result = parseDomainInput("cooldomain");
    expect(result.label).toBe("cooldomain");
    expect(result.tld).toBeNull();
  });

  it("parses domain with TLD", () => {
    const result = parseDomainInput("cooldomain.online");
    expect(result.label).toBe("cooldomain");
    expect(result.tld).toBe("online");
  });

  it("normalizes to lowercase", () => {
    const result = parseDomainInput("CoolDomain.Online");
    expect(result.label).toBe("cooldomain");
    expect(result.tld).toBe("online");
  });

  it("handles subdomain format", () => {
    const result = parseDomainInput("sub.domain.online");
    expect(result.label).toBe("sub.domain");
    expect(result.tld).toBe("online");
  });

  it("trims whitespace", () => {
    const result = parseDomainInput("  domain.online  ");
    expect(result.label).toBe("domain");
    expect(result.tld).toBe("online");
  });
});

describe("getAutocompleteSuggestion", () => {
  describe("without dot", () => {
    it("suggests adding default TLD", () => {
      const result = getAutocompleteSuggestion("cooldomain");
      expect(result).toBe("cooldomain.online");
    });

    it("uses custom TLDs", () => {
      const result = getAutocompleteSuggestion("cooldomain", ["xyz", "com"]);
      expect(result).toBe("cooldomain.xyz");
    });

    it("returns null for empty input", () => {
      const result = getAutocompleteSuggestion("");
      expect(result).toBeNull();
    });

    it("returns null for whitespace-only input", () => {
      const result = getAutocompleteSuggestion("   ");
      expect(result).toBeNull();
    });
  });

  describe("with dot", () => {
    it("suggests completing partial TLD", () => {
      const result = getAutocompleteSuggestion("domain.on", ["online", "org"]);
      expect(result).toBe("domain.online");
    });

    it("returns null when TLD is complete", () => {
      const result = getAutocompleteSuggestion("domain.online", ["online"]);
      expect(result).toBeNull();
    });

    it("returns null when no matching TLD", () => {
      const result = getAutocompleteSuggestion("domain.xyz", ["online", "com"]);
      expect(result).toBeNull();
    });
  });
});
