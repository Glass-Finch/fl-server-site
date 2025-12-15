/**
 * Auth Utility Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { isAuthorized } from "./auth";

describe("isAuthorized", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns true when authorization header matches SYNC_SECRET", () => {
    const request = new NextRequest("http://localhost/api/test", {
      headers: { Authorization: "Bearer test-secret" },
    });

    expect(isAuthorized(request)).toBe(true);
  });

  it("returns false when authorization header is missing", () => {
    const request = new NextRequest("http://localhost/api/test");

    expect(isAuthorized(request)).toBe(false);
  });

  it("returns false when authorization header has wrong secret", () => {
    const request = new NextRequest("http://localhost/api/test", {
      headers: { Authorization: "Bearer wrong-secret" },
    });

    expect(isAuthorized(request)).toBe(false);
  });

  it("returns false when authorization header format is wrong", () => {
    const request = new NextRequest("http://localhost/api/test", {
      headers: { Authorization: "test-secret" }, // Missing "Bearer " prefix
    });

    expect(isAuthorized(request)).toBe(false);
  });

  it("returns false when SYNC_SECRET is not configured", () => {
    delete process.env.SYNC_SECRET;
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const request = new NextRequest("http://localhost/api/test", {
      headers: { Authorization: "Bearer test-secret" },
    });

    expect(isAuthorized(request)).toBe(false);
    expect(consoleSpy).toHaveBeenCalledWith("SYNC_SECRET not configured");

    consoleSpy.mockRestore();
  });
});
