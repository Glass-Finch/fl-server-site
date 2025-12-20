/**
 * Domain Disable/Enable API Route Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  disableDomain: vi.fn(),
  enableDomain: vi.fn(),
  insertLog: vi.fn(),
}));

// Helper to create test request
function createRequest(
  body: { disabled: boolean },
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/mydomain.online/disable"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/domains/[domain]/disable", () => {
  let mockSupabase: {
    disableDomain: Mock;
    enableDomain: Mock;
    insertLog: Mock;
  };

  const originalEnv = process.env;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockSupabase.insertLog.mockResolvedValue(undefined);
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns 401 when not authorized", async () => {
    const request = createRequest({ disabled: true });
    const response = await POST(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(401);
    expect(json.error).toBe("Unauthorized");
  });

  it("returns 400 when disabled parameter is missing", async () => {
    const request = new NextRequest(
      new URL("http://localhost/api/domains/mydomain.online/disable"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-secret",
        },
        body: JSON.stringify({}),
      }
    );

    const response = await POST(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toContain("disabled");
  });

  it("disables domain successfully", async () => {
    mockSupabase.disableDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online", disabled: true },
    });

    const request = createRequest({ disabled: true }, { Authorization: "Bearer test-secret" });

    const response = await POST(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.disabled).toBe(true);
    expect(mockSupabase.disableDomain).toHaveBeenCalledWith("mydomain.online");
  });

  it("enables domain successfully", async () => {
    mockSupabase.enableDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online", disabled: false },
    });

    const request = createRequest({ disabled: false }, { Authorization: "Bearer test-secret" });

    const response = await POST(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.disabled).toBe(false);
    expect(mockSupabase.enableDomain).toHaveBeenCalledWith("mydomain.online");
  });

  it("returns error when domain not found (disable)", async () => {
    mockSupabase.disableDomain.mockResolvedValue({
      success: false,
      error: "Domain not found",
    });

    const request = createRequest({ disabled: true }, { Authorization: "Bearer test-secret" });

    const response = await POST(request, {
      params: Promise.resolve({ domain: "notfound.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found");
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "error",
      "Failed to disable notfound.online: Domain not found",
      { domain: "notfound.online", error: "Domain not found" }
    );
  });

  it("returns error when domain not found (enable)", async () => {
    mockSupabase.enableDomain.mockResolvedValue({
      success: false,
      error: "Domain not found",
    });

    const request = createRequest({ disabled: false }, { Authorization: "Bearer test-secret" });

    const response = await POST(request, {
      params: Promise.resolve({ domain: "notfound.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found");
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "error",
      "Failed to enable notfound.online: Domain not found",
      { domain: "notfound.online", error: "Domain not found" }
    );
  });

  it("handles errors gracefully", async () => {
    mockSupabase.disableDomain.mockRejectedValue(new Error("Database error"));

    const request = createRequest({ disabled: true }, { Authorization: "Bearer test-secret" });

    const response = await POST(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("Database error");
  });

  it("handles non-Error thrown values", async () => {
    mockSupabase.disableDomain.mockRejectedValue("string error");

    const request = createRequest({ disabled: true }, { Authorization: "Bearer test-secret" });

    const response = await POST(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("Unknown error");
  });

  // Edge case tests (Issue #115)
  describe("edge cases", () => {
    it("returns 400 for invalid JSON body", async () => {
      const request = new NextRequest(
        new URL("http://localhost/api/domains/mydomain.online/disable"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-secret",
          },
          body: "{ invalid json }",
        }
      );

      const response = await POST(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Invalid JSON in request body");
    });

    it("returns 400 for string 'true' instead of boolean", async () => {
      const request = new NextRequest(
        new URL("http://localhost/api/domains/mydomain.online/disable"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-secret",
          },
          body: JSON.stringify({ disabled: "true" }),
        }
      );

      const response = await POST(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toContain("must be boolean");
    });

    it("returns 400 for null disabled value", async () => {
      const request = new NextRequest(
        new URL("http://localhost/api/domains/mydomain.online/disable"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-secret",
          },
          body: JSON.stringify({ disabled: null }),
        }
      );

      const response = await POST(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Missing or invalid 'disabled' parameter (must be boolean)");
    });

    // Domain param normalization (empty, whitespace, uppercase) is tested in route-utils.test.ts

    it("returns 400 for empty object body (no disabled key)", async () => {
      const request = new NextRequest(
        new URL("http://localhost/api/domains/mydomain.online/disable"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-secret",
          },
          body: JSON.stringify({}),
        }
      );

      const response = await POST(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Missing or invalid 'disabled' parameter (must be boolean)");
    });
  });
});
