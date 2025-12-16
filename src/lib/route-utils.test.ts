/**
 * Route Utils Tests
 *
 * These tests cover all edge cases for domain parameter normalization.
 * Individual route tests should NOT duplicate these - they test the utility once here.
 */

import { describe, it, expect } from "vitest";
import { normalizeDomainParam } from "./route-utils";

describe("normalizeDomainParam", () => {
  it("returns null for undefined input", () => {
    expect(normalizeDomainParam(undefined)).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(normalizeDomainParam("")).toBeNull();
  });

  it("returns null for whitespace-only string", () => {
    expect(normalizeDomainParam("   ")).toBeNull();
    expect(normalizeDomainParam("\t")).toBeNull();
    expect(normalizeDomainParam("\n")).toBeNull();
  });

  it("normalizes uppercase to lowercase", () => {
    expect(normalizeDomainParam("MUSIC.ONLINE")).toBe("music.online");
    expect(normalizeDomainParam("MyDomain.Online")).toBe("mydomain.online");
  });

  it("trims leading and trailing whitespace", () => {
    expect(normalizeDomainParam("  music.online  ")).toBe("music.online");
    expect(normalizeDomainParam("\tmusic.online\n")).toBe("music.online");
  });

  it("handles mixed case with whitespace", () => {
    expect(normalizeDomainParam("  MUSIC.ONLINE  ")).toBe("music.online");
  });

  it("returns valid domain unchanged (lowercase, no whitespace)", () => {
    expect(normalizeDomainParam("music.online")).toBe("music.online");
    expect(normalizeDomainParam("my-domain.online")).toBe("my-domain.online");
  });
});
