/**
 * Status route tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  getPlaylistFromCache: vi.fn(),
  getAllDomains: vi.fn(),
}));

vi.mock("@/lib/spotify", () => ({
  getPlaylistId: vi.fn(() => "test-playlist-id"),
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

import { GET } from "./route";
import { getPlaylistFromCache, getAllDomains } from "@/lib/supabase";

describe("GET /api/status", () => {
  const mockTracks = [
    {
      track: {
        id: "track-1",
        name: "Test Song",
        artists: [{ name: "Artist 1" }, { name: "Artist 2" }],
        external_urls: { spotify: "https://open.spotify.com/track/track-1" },
      },
      added_at: "2024-06-15T12:00:00Z",
    },
    {
      track: null, // Local file
      added_at: "2024-06-14T12:00:00Z",
    },
  ];

  const mockDomains = [
    {
      domain: "test1.online",
      track_name: "Test Song 1",
      cost_usd: 2.99,
      created_at: "2024-06-15T10:00:00Z",
      vercel_domain_added: true,
      vercel_verified: true,
      vercel_nameservers_set: true,
      disabled: false,
      last_error: null,
    },
    {
      domain: "test2.online",
      track_name: "Test Song 2",
      cost_usd: 2.99,
      created_at: "2024-06-14T10:00:00Z",
      vercel_domain_added: true,
      vercel_verified: false,
      vercel_nameservers_set: false,
      disabled: false,
      last_error: "Verification pending",
    },
    {
      domain: "test3.online",
      track_name: "Test Song 3",
      cost_usd: 2.99,
      created_at: "2024-06-13T10:00:00Z",
      vercel_domain_added: true,
      vercel_verified: true,
      vercel_nameservers_set: true,
      disabled: true,
      last_error: null,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-06-15T12:00:00.000Z"));

    vi.mocked(getPlaylistFromCache).mockResolvedValue(mockTracks);
    vi.mocked(getAllDomains).mockResolvedValue(mockDomains);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns tracks and domains without checks", async () => {
    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.timestamp).toBe("2024-06-15T12:00:00.000Z");
    expect(json.playlistId).toBe("test-playlist-id");
    expect(json.tracks).toHaveLength(2);
    expect(json.domains).toHaveLength(3);
  });

  it("formats tracks correctly", async () => {
    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(json.tracks[0]).toEqual({
      name: "Test Song",
      artists: "Artist 1, Artist 2",
      addedAt: "2024-06-15T12:00:00Z",
      spotifyUrl: "https://open.spotify.com/track/track-1",
      trackId: "track-1",
    });
  });

  it("handles null tracks (local files)", async () => {
    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(json.tracks[1]).toEqual({
      name: "Unknown",
      artists: "Unknown",
      addedAt: "2024-06-14T12:00:00Z",
      spotifyUrl: null,
      trackId: null,
    });
  });

  it("formats domains correctly", async () => {
    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0]).toMatchObject({
      domain: "test1.online",
      trackName: "Test Song 1",
      costUsd: 2.99,
      registered: true,
      vercelAdded: true,
      verified: true,
      dnsConfigured: true,
      disabled: false,
      error: null,
    });
  });

  it("calculates summary correctly", async () => {
    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(json.summary).toEqual({
      total: 3,
      active: 1, // verified + dns + not disabled
      pending: 1, // not verified or no dns
      disabled: 1,
    });
  });

  it("runs DNS and HTTP checks when check=true", async () => {
    // Mock DNS response
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("dns.google")) {
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              Status: 0,
              Answer: [{ data: "76.76.21.21" }],
            }),
        });
      }
      // Mock HTTP response
      return Promise.resolve({
        ok: true,
        status: 200,
      });
    });

    const request = new NextRequest("http://localhost/api/status?check=true");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0]).toMatchObject({
      dnsOk: true,
      dnsIp: "76.76.21.21",
      httpOk: true,
      httpStatus: 200,
    });
  });

  it("handles DNS check failure", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("dns.google")) {
        return Promise.reject(new Error("DNS lookup failed"));
      }
      return Promise.resolve({ ok: true, status: 200 });
    });

    const request = new NextRequest("http://localhost/api/status?check=true");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0].dnsOk).toBe(false);
    expect(json.domains[0].dnsIp).toBeUndefined();
  });

  it("handles HTTP check failure", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("dns.google")) {
        return Promise.resolve({
          json: () => Promise.resolve({ Status: 0, Answer: [{ data: "76.76.21.21" }] }),
        });
      }
      return Promise.reject(new Error("Connection refused"));
    });

    const request = new NextRequest("http://localhost/api/status?check=true");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0].httpOk).toBe(false);
    expect(json.domains[0].httpStatus).toBeUndefined();
  });

  it("handles wrong IP in DNS response", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("dns.google")) {
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              Status: 0,
              Answer: [{ data: "1.2.3.4" }], // Wrong IP
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200 });
    });

    const request = new NextRequest("http://localhost/api/status?check=true");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0].dnsOk).toBe(false);
    expect(json.domains[0].dnsIp).toBe("1.2.3.4");
  });

  it("handles no DNS Answer", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("dns.google")) {
        return Promise.resolve({
          json: () => Promise.resolve({ Status: 3 }), // NXDOMAIN
        });
      }
      return Promise.resolve({ ok: true, status: 200 });
    });

    const request = new NextRequest("http://localhost/api/status?check=true");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0].dnsOk).toBe(false);
    expect(json.domains[0].dnsIp).toBeUndefined();
  });

  it("returns 500 on database error", async () => {
    vi.mocked(getPlaylistFromCache).mockRejectedValue(new Error("DB connection failed"));

    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("DB connection failed");
  });

  it("handles non-Error exceptions", async () => {
    vi.mocked(getPlaylistFromCache).mockRejectedValue("String error");

    const request = new NextRequest("http://localhost/api/status");
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("String error");
  });
});
