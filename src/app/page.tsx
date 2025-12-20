import { getAllDomains, getPlaylistFromCache } from "@/lib/supabase";
import type { PlaylistTrack } from "@/lib/spotify";
import { getPlaylistInfo } from "@/lib/spotify";
import { logError } from "@/lib/logger";
import Dashboard from "./Dashboard";

// ISR: Revalidate every 5 minutes (#70)
// Reads from Supabase cache, not Spotify directly (#78)
export const revalidate = 300;

export default async function Home() {
  // Fetch data server-side with error handling (#68)
  // Tracks come from Supabase cache to avoid Spotify rate limits (#78)
  let tracks: PlaylistTrack[] = [];
  let domains: Awaited<ReturnType<typeof getAllDomains>> = [];
  let playlistInfo: { name: string; cover: string | null } | null = null;

  try {
    [tracks, domains, playlistInfo] = await Promise.all([
      getPlaylistFromCache(),
      getAllDomains(),
      getPlaylistInfo(),
    ]);
  } catch (error) {
    await logError("Home/fetchInitialData", error);
    // Page loads with empty data instead of crashing
  }

  // All tracks, newest first (#69)
  const allTracks = tracks.map((t) => ({
    name: t.track?.name || "Unknown",
    artists: t.track?.artists.map((a: { name: string }) => a.name).join(", ") || "Unknown",
    addedAt: t.added_at,
    spotifyUrl: t.track?.external_urls?.spotify || null,
    trackId: t.track?.id || undefined,
  }));

  const domainData = domains.map((d) => ({
    domain: d.domain,
    trackName: d.track_name,
    costUsd: d.cost_usd,
    createdAt: d.created_at,
    registered: true,
    vercelAdded: d.vercel_domain_added,
    verified: d.vercel_verified,
    dnsConfigured: d.vercel_nameservers_set,
    disabled: d.disabled,
    redirectTo: d.redirect_to || null,
    error: d.last_error,
  }));

  // Auth token for domain management (server-side only)
  const authToken = process.env.SYNC_SECRET || "";

  return (
    <Dashboard
      initialTracks={allTracks}
      initialDomains={domainData}
      authToken={authToken}
      playlistCover={playlistInfo?.cover || null}
      playlistName={playlistInfo?.name || null}
    />
  );
}
