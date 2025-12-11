import { getAllDomains } from "@/lib/supabase";
import { getAllPlaylistTracks } from "@/lib/spotify";
import Dashboard from "./Dashboard";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Home() {
  // Fetch data server-side
  const [tracks, domains] = await Promise.all([
    getAllPlaylistTracks(),
    getAllDomains(),
  ]);

  // Include trackId for audio features lookup (Issue #6, #14)
  const recentTracks = tracks.slice(0, 5).map((t) => ({
    name: t.track?.name || "Unknown",
    artists: t.track?.artists.map((a) => a.name).join(", ") || "Unknown",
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
    error: d.last_error,
  }));

  const playlistId = process.env.SPOTIFY_PLAYLIST_ID || "";

  return (
    <Dashboard
      initialTracks={recentTracks}
      initialDomains={domainData}
      playlistId={playlistId}
    />
  );
}
