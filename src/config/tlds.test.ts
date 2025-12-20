/**
 * TLD Configuration Tests
 *
 * Tests for TLD environment variable parsing.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { getTlds } from "./tlds";

describe("tlds", () => {
  beforeEach(() => {
    // Clear env between tests
    vi.unstubAllEnvs();
  });

  it("returns default TLD (online only) when env not set", () => {
    expect(getTlds()).toEqual(["online"]);
  });

  it("parses single TLD from env", () => {
    vi.stubEnv("TLDS", "online");
    expect(getTlds()).toEqual(["online"]);
  });

  it("parses comma-separated TLDs from env", () => {
    vi.stubEnv("TLDS", "online,xyz,com");
    expect(getTlds()).toEqual(["online", "xyz", "com"]);
  });

  it("trims whitespace from TLDs", () => {
    vi.stubEnv("TLDS", " online , site ");
    expect(getTlds()).toEqual(["online", "site"]);
  });

  it("converts to lowercase", () => {
    vi.stubEnv("TLDS", "ONLINE,SITE");
    expect(getTlds()).toEqual(["online", "site"]);
  });

  it("filters empty strings from result", () => {
    vi.stubEnv("TLDS", "online,,site,");
    expect(getTlds()).toEqual(["online", "site"]);
  });

  it("handles empty env var by returning defaults", () => {
    vi.stubEnv("TLDS", "");
    // Empty string is falsy, so defaults are returned
    expect(getTlds()).toEqual(["online"]);
  });

  it("handles only whitespace env var", () => {
    vi.stubEnv("TLDS", "   ");
    // Only whitespace trims to empty, filters out
    expect(getTlds()).toEqual([]);
  });

  it("handles mixed case and spacing", () => {
    vi.stubEnv("TLDS", " ONLINE , Site , XYZ ");
    expect(getTlds()).toEqual(["online", "site", "xyz"]);
  });
});
