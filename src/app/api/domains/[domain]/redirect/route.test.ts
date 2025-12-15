/**
 * Domain Redirect API Route Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  setDomainRedirect: vi.fn(),
  insertLog: vi.fn(),
}));

// Helper to create test request
function createRequest(
  body: { redirectUrl: string | null },
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(new URL("http://localhost/api/domains/mydomain.online/redirect"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/domains/[domain]/redirect", () => {
  let mockSupabase: {
    setDomainRedirect: Mock;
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
    const request = createRequest({ redirectUrl: "https://target.com" });
    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(401);
    expect(json.error).toBe("Unauthorized");
  });

  it("sets redirect URL successfully", async () => {
    mockSupabase.setDomainRedirect.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online", redirect_to: "https://target.com" },
    });

    const request = createRequest(
      { redirectUrl: "https://target.com" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.redirectUrl).toBe("https://target.com");
    expect(mockSupabase.setDomainRedirect).toHaveBeenCalledWith("mydomain.online", "https://target.com");
  });

  it("clears redirect URL with null", async () => {
    mockSupabase.setDomainRedirect.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online", redirect_to: null },
    });

    const request = createRequest(
      { redirectUrl: null },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.redirectUrl).toBeNull();
    expect(mockSupabase.setDomainRedirect).toHaveBeenCalledWith("mydomain.online", null);
  });

  it("returns 400 for invalid URL format", async () => {
    const request = createRequest(
      { redirectUrl: "not-a-valid-url" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toContain("Invalid redirect URL");
  });

  it("returns 400 for non-http/https URLs", async () => {
    const request = createRequest(
      { redirectUrl: "ftp://target.com" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toContain("Invalid redirect URL");
  });

  it("accepts http URLs", async () => {
    mockSupabase.setDomainRedirect.mockResolvedValue({
      success: true,
      domain: { domain: "mydomain.online", redirect_to: "http://target.com" },
    });

    const request = createRequest(
      { redirectUrl: "http://target.com" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it("returns error when domain not found", async () => {
    mockSupabase.setDomainRedirect.mockResolvedValue({
      success: false,
      error: "Domain not found",
    });

    const request = createRequest(
      { redirectUrl: "https://target.com" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "notfound.online" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Domain not found");
  });

  it("handles errors gracefully", async () => {
    mockSupabase.setDomainRedirect.mockRejectedValue(new Error("Database error"));

    const request = createRequest(
      { redirectUrl: "https://target.com" },
      { Authorization: "Bearer test-secret" }
    );

    const response = await POST(request, { params: Promise.resolve({ domain: "mydomain.online" }) });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("Database error");
  });
});
