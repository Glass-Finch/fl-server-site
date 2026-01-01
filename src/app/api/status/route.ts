/**
 * Dashboard Status API
 *
 * GET /api/status - Returns dashboard data (tracks + domains)
 * GET /api/status?check=true - Also runs live DNS/HTTP checks
 */

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getAllDomains, getPlaylistFromCache } from "@/lib/supabase";
import { getPlaylistId } from "@/lib/spotify";
import { logError } from "@/lib/logger";
import { VERCEL_IP } from "@/lib/constants";

interface DnsResponse {
  Status: number;
  Answer?: { data: string }[];
}

/**
 * Check DNS A record using DNS over HTTPS (Google)
 */
async function checkDns(domain: string): Promise<{ ok: boolean; ip?: string }> {
  try {
    const res = await fetch(`https://dns.google/resolve?name=${domain}&type=A`, {
      next: { revalidate: 0 },
    });
    const data: DnsResponse = await res.json();
    const ip = data.Answer?.[0]?.data;
    return { ok: ip === VERCEL_IP, ip };
  } catch (error) {
    // Expected failure - DNS may not resolve for new domains
    return { ok: false };
  }
}

/**
 * Check HTTP response from domain
 */
async function checkHttp(domain: string): Promise<{ ok: boolean; status?: number }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(`https://${domain}`, {
      method: "HEAD",
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeout);
    return { ok: res.ok, status: res.status };
  } catch (error) {
    // Expected failure - HTTP may fail for unconfigured domains
    return { ok: false };
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = request.nextUrl.searchParams;
  const runChecks = searchParams.get("check") === "true";

  try {
    // Fetch data in parallel - tracks from cache to avoid Spotify rate limits (#78)
    const [tracks, domains] = await Promise.all([getPlaylistFromCache(), getAllDomains()]);

    // Format tracks (last 5)
    // Include trackId for audio features lookup (Issue #6, #14)
    const recentTracks = tracks.slice(0, 5).map((t) => ({
      name: t.track?.name || "Unknown",
      artists: t.track?.artists.map((a: { name: string }) => a.name).join(", ") || "Unknown",
      addedAt: t.added_at,
      spotifyUrl: t.track?.external_urls?.spotify || null,
      trackId: t.track?.id || null,
    }));

    // Format domains with optional live checks
    const domainStatuses = await Promise.all(
      domains.map(async (d) => {
        const base = {
          domain: d.domain,
          trackName: d.track_name,
          costUsd: d.cost_usd,
          createdAt: d.created_at,
          // Default to namesilo for legacy domains without registrar column (Issue #205)
          registrar: d.registrar || "namesilo",
          registered: true,
          vercelAdded: d.vercel_domain_added,
          verified: d.vercel_verified,
          dnsConfigured: d.vercel_nameservers_set,
          disabled: d.disabled,
          error: d.last_error,
        };

        if (runChecks) {
          const [dns, http] = await Promise.all([checkDns(d.domain), checkHttp(d.domain)]);
          return {
            ...base,
            dnsOk: dns.ok,
            dnsIp: dns.ip,
            httpOk: http.ok,
            httpStatus: http.status,
          };
        }

        return base;
      })
    );

    // Calculate summary
    const summary = {
      total: domains.length,
      active: domains.filter((d) => d.vercel_verified && d.vercel_nameservers_set && !d.disabled)
        .length,
      pending: domains.filter((d) => !d.vercel_verified || !d.vercel_nameservers_set).length,
      disabled: domains.filter((d) => d.disabled).length,
    };

    return NextResponse.json({
      timestamp: new Date().toISOString(),
      playlistId: getPlaylistId(),
      tracks: recentTracks,
      domains: domainStatuses,
      summary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logError("GET /api/status", error, { message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
