/**
 * Status route tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import type { PlaylistTrack } from "@/lib/spotify";

// Mock dependencies
vi.mock("@/lib/supabase", () => ({
  getPlaylistFromCache: vi.fn(),
  getAllDomains: vi.fn(),
  insertLog: vi.fn(),
}));

vi.mock("@/lib/spotify", () => ({
  getPlaylistId: vi.fn(() => "test-playlist-id"),
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

import { GET } from "./route";
import { getPlaylistFromCache, getAllDomains, type Domain } from "@/lib/supabase";

describe("GET /api/status", () => {
  const mockTracks: PlaylistTrack[] = [
    {
      track: {
        id: "track-1",
        name: "Test Song",
        artists: [{ name: "Artist 1" }, { name: "Artist 2" }],
        external_urls: { spotify: "https://open.spotify.com/track/track-1" },
        album: { name: "Test Album" },
      },
      added_at: "2024-06-15T12:00:00Z",
    },
    {
      track: null, // Local file
      added_at: "2024-06-14T12:00:00Z",
    },
  ];

  const mockDomains: Domain[] = [
    {
      id: "1",
      domain: "test1.online",
      label: "test1",
      tld: "online",
      track_id: "track-1",
      track_name: "Test Song 1",
      cost_usd: 2.99,
      created_at: "2024-06-15T10:00:00Z",
      registrar: "namesilo",
      vercel_domain_added: true,
      vercel_verified: true,
      vercel_nameservers_set: true,
      disabled: false,
      redirect_to: null,
      last_error: null,
      verification_txt_host: null,
      verification_txt_value: null,
      verification_attempts: 0,
    },
    {
      id: "2",
      domain: "test2.online",
      label: "test2",
      tld: "online",
      track_id: "track-2",
      track_name: "Test Song 2",
      cost_usd: 2.99,
      created_at: "2024-06-14T10:00:00Z",
      registrar: "namesilo",
      vercel_domain_added: true,
      vercel_verified: false,
      vercel_nameservers_set: false,
      disabled: false,
      redirect_to: null,
      last_error: "Verification pending",
      verification_txt_host: "_vercel.test2.online",
      verification_txt_value: "vc-domain-verify=test2",
      verification_attempts: 1,
    },
    {
      id: "3",
      domain: "test3.online",
      label: "test3",
      tld: "online",
      track_id: "track-3",
      track_name: "Test Song 3",
      cost_usd: 2.99,
      created_at: "2024-06-13T10:00:00Z",
      registrar: "namesilo",
      vercel_domain_added: true,
      vercel_verified: true,
      vercel_nameservers_set: true,
      disabled: true,
      redirect_to: null,
      last_error: null,
      verification_txt_host: null,
      verification_txt_value: null,
      verification_attempts: 0,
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

  it.each([
    {
      name: "successful DNS and HTTP checks",
      dns: { Status: 0, Answer: [{ data: "76.76.21.21" }] },
      http: { ok: true, status: 200 },
      expected: { dnsOk: true, dnsIp: "76.76.21.21", httpOk: true, httpStatus: 200 },
    },
    {
      name: "wrong IP in DNS response",
      dns: { Status: 0, Answer: [{ data: "1.2.3.4" }] },
      http: { ok: true, status: 200 },
      expected: { dnsOk: false, dnsIp: "1.2.3.4", httpOk: true, httpStatus: 200 },
    },
    {
      name: "no DNS Answer (NXDOMAIN)",
      dns: { Status: 3 },
      http: { ok: true, status: 200 },
      expected: { dnsOk: false, httpOk: true, httpStatus: 200 },
    },
  ])("handles $name", async ({ dns, http, expected }) => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("dns.google")) {
        return Promise.resolve({ json: () => Promise.resolve(dns) });
      }
      return Promise.resolve(http);
    });

    const request = new NextRequest("http://localhost/api/status?check=true");
    const response = await GET(request);
    const json = await response.json();

    expect(json.domains[0]).toMatchObject(expected);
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
    expect(json.domains[0]).not.toHaveProperty("dnsIp");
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
    expect(json.domains[0]).not.toHaveProperty("httpStatus");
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
