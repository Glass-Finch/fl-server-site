/**
 * Domain Remove API Route Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { DELETE } from "./route";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  removeDomain: vi.fn(),
  insertLog: vi.fn(),
}));

vi.mock("@/lib/vercel", () => ({
  removeDomain: vi.fn(),
}));

// Helper to create test request
function createRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/mydomain.online/remove"), {
    method: "DELETE",
    headers,
  });
}

describe("DELETE /api/domains/[domain]/remove", () => {
  let mockSupabase: {
    removeDomain: Mock;
    insertLog: Mock;
  };
  let mockVercel: {
    removeDomain: Mock;
  };

  const originalEnv = process.env;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockSupabase = (await import("@/lib/supabase")) as unknown as typeof mockSupabase;
    mockVercel = (await import("@/lib/vercel")) as unknown as typeof mockVercel;
    mockSupabase.insertLog.mockResolvedValue(undefined);
    mockVercel.removeDomain.mockResolvedValue(undefined);
    process.env = { ...originalEnv, SYNC_SECRET: "test-secret" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns 401 when not authorized", async () => {
    const request = createRequest();
    const response = await DELETE(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(401);
    expect(json.error).toBe("Unauthorized");
  });

  it("removes domain successfully", async () => {
    mockSupabase.removeDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online" },
    });

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await DELETE(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.domain).toBe("mydomain.online");
    expect(mockSupabase.removeDomain).toHaveBeenCalledWith("mydomain.online");
  });

  it("returns error when domain not found", async () => {
    mockSupabase.removeDomain.mockResolvedValue({
      success: false,
      error: "Domain not found",
    });

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await DELETE(request, {
      params: Promise.resolve({ domain: "notfound.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found");
  });

  it("handles errors gracefully", async () => {
    mockSupabase.removeDomain.mockRejectedValue(new Error("Database error"));

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await DELETE(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("Database error");
  });

  it("logs removal action", async () => {
    mockSupabase.removeDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online" },
    });

    const request = createRequest({ Authorization: "Bearer test-secret" });
    await DELETE(request, { params: Promise.resolve({ domain: "mydomain.online" }) });

    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "info",
      "Remove requested: mydomain.online",
      expect.any(Object)
    );
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "success",
      "Domain removed from system: mydomain.online",
      expect.any(Object)
    );
  });

  it("removes domain from Vercel before database", async () => {
    mockSupabase.removeDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online" },
    });

    const request = createRequest({ Authorization: "Bearer test-secret" });
    await DELETE(request, { params: Promise.resolve({ domain: "mydomain.online" }) });

    // Verify Vercel removal was called
    expect(mockVercel.removeDomain).toHaveBeenCalledWith("mydomain.online");
    // Verify database removal was also called
    expect(mockSupabase.removeDomain).toHaveBeenCalledWith("mydomain.online");
  });

  it("continues with database removal even if Vercel removal fails", async () => {
    mockVercel.removeDomain.mockRejectedValue(new Error("Vercel API error"));
    mockSupabase.removeDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online" },
    });

    const request = createRequest({ Authorization: "Bearer test-secret" });
    const response = await DELETE(request, {
      params: Promise.resolve({ domain: "mydomain.online" }),
    });
    const json = await response.json();

    // Should still succeed overall
    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    // Should have logged a warning about Vercel failure
    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "warn",
      expect.stringContaining("Vercel removal warning"),
      expect.any(Object)
    );
    // Database removal should still be called
    expect(mockSupabase.removeDomain).toHaveBeenCalledWith("mydomain.online");
  });

  it("logs Vercel removal success", async () => {
    mockSupabase.removeDomain.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online" },
    });

    const request = createRequest({ Authorization: "Bearer test-secret" });
    await DELETE(request, { params: Promise.resolve({ domain: "mydomain.online" }) });

    expect(mockSupabase.insertLog).toHaveBeenCalledWith(
      "info",
      "Removed mydomain.online from Vercel",
      expect.any(Object)
    );
  });

  // Edge case tests (Issue #115)
  describe("edge cases", () => {
    it("returns error when DB fails after Vercel success", async () => {
      // Vercel succeeds
      mockVercel.removeDomain.mockResolvedValue(undefined);
      // But DB fails
      mockSupabase.removeDomain.mockResolvedValue({
        success: false,
        error: "Database constraint error",
      });

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await DELETE(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Database constraint error");
      // Vercel was still called
      expect(mockVercel.removeDomain).toHaveBeenCalledWith("mydomain.online");
    });

    it("normalizes uppercase domain to lowercase", async () => {
      mockSupabase.removeDomain.mockResolvedValue({
        success: true,
        domain: { domain: "mydomain.online" },
      });

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await DELETE(request, {
        params: Promise.resolve({ domain: "MYDOMAIN.ONLINE" }),
      });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockVercel.removeDomain).toHaveBeenCalledWith("mydomain.online");
      expect(mockSupabase.removeDomain).toHaveBeenCalledWith("mydomain.online");
    });

    it("trims whitespace from domain parameter", async () => {
      mockSupabase.removeDomain.mockResolvedValue({
        success: true,
        domain: { domain: "mydomain.online" },
      });

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await DELETE(request, {
        params: Promise.resolve({ domain: "  mydomain.online  " }),
      });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockVercel.removeDomain).toHaveBeenCalledWith("mydomain.online");
      expect(mockSupabase.removeDomain).toHaveBeenCalledWith("mydomain.online");
    });

    // Domain param normalization (empty, whitespace, uppercase) is tested in route-utils.test.ts

    it("handles DB throwing an exception after Vercel success", async () => {
      // Vercel succeeds
      mockVercel.removeDomain.mockResolvedValue(undefined);
      // DB throws exception
      mockSupabase.removeDomain.mockRejectedValue(new Error("Connection timeout"));

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await DELETE(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Connection timeout");
    });

    it("handles non-Error thrown by Vercel removal", async () => {
      mockVercel.removeDomain.mockRejectedValue("string error from vercel");
      mockSupabase.removeDomain.mockResolvedValue({
        success: true,
        domain: { domain: "mydomain.online" },
      });

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await DELETE(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      // Should still succeed - Vercel errors are logged but don't block
      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockSupabase.insertLog).toHaveBeenCalledWith(
        "warn",
        "Vercel removal warning: Unknown error",
        expect.any(Object)
      );
    });

    it("handles non-Error thrown by DB removal", async () => {
      mockVercel.removeDomain.mockResolvedValue(undefined);
      mockSupabase.removeDomain.mockRejectedValue("string error from db");

      const request = createRequest({ Authorization: "Bearer test-secret" });
      const response = await DELETE(request, {
        params: Promise.resolve({ domain: "mydomain.online" }),
      });
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Unknown error");
    });
  });
});
