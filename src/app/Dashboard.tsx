"use client";

import { useState, useEffect } from "react";
import WaveformVisualizer from "./components/WaveformVisualizer";
import LogPanel from "./components/LogPanel";
import DomainTable from "./components/DomainTable";
import StaticLyrics from "./components/StaticLyrics";
import { useSimulatedAudio } from "../hooks/useAudioAnalyser";

interface Track {
  name: string;
  artists: string;
  addedAt: string;
  spotifyUrl: string | null;
  trackId?: string; // Spotify track ID for audio features
}

interface AudioFeatures {
  tempo: number;
  energy: number;
}

interface Domain {
  domain: string;
  trackName: string;
  costUsd: number;
  createdAt: string;
  registered: boolean;
  vercelAdded: boolean;
  verified: boolean;
  dnsConfigured: boolean;
  disabled: boolean;
  error: string | null;
  dnsOk?: boolean;
  dnsIp?: string;
  httpOk?: boolean;
  httpStatus?: number;
}

interface Props {
  initialTracks: Track[];
  initialDomains: Domain[];
  playlistId: string;
}

function formatTimeSince(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

export default function Dashboard({ initialTracks, initialDomains, playlistId }: Props) {
  const [domains, setDomains] = useState(initialDomains);
  const [checking, setChecking] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  // Current track from latest playlist item
  const [currentTrack, setCurrentTrack] = useState<Track | null>(
    initialTracks.length > 0 ? initialTracks[0] : null
  );

  // Audio features for waveform animation (Issue #6, #14)
  const [audioFeatures, setAudioFeatures] = useState<AudioFeatures>({
    tempo: 120,
    energy: 0.5,
  });

  // Simulated audio visualization based on track's audio features
  // Embedded player doesn't give us playback state, so just animate continuously
  const frequencyData = useSimulatedAudio(
    audioFeatures.tempo,
    audioFeatures.energy,
    true,  // Always animate
    24     // barCount
  );

  // Fetch audio features when track changes (Issue #14)
  useEffect(() => {
    async function fetchAudioFeatures() {
      if (!currentTrack?.trackId) return;

      try {
        const res = await fetch(`/api/audio-features?trackId=${currentTrack.trackId}`);
        if (!res.ok) return;

        const data = await res.json();
        setAudioFeatures({
          tempo: data.tempo || 120,
          energy: data.energy || 0.5,
        });
      } catch (err) {
        console.error("Failed to fetch audio features:", err);
      }
    }

    fetchAudioFeatures();
  }, [currentTrack?.trackId]);

  // Update last sync time display
  const [, forceUpdate] = useState({});
  useEffect(() => {
    const interval = setInterval(() => forceUpdate({}), 1000);
    return () => clearInterval(interval);
  }, []);

  // Poll for currently playing track every 5 seconds
  // Uses Spotify's currently-playing API to get actual playback
  useEffect(() => {
    const pollCurrentlyPlaying = async () => {
      try {
        const res = await fetch("/api/currently-playing");
        if (!res.ok) return;
        const data = await res.json();

        if (data.track) {
          // Only update if track name changed
          if (data.track.name !== currentTrack?.name) {
            setCurrentTrack({
              name: data.track.name,
              artists: data.track.artists,
              trackId: data.track.trackId,
              spotifyUrl: data.track.spotifyUrl,
              addedAt: new Date().toISOString(),
            });
          }
        }
      } catch (err) {
        console.error("Failed to poll currently playing:", err);
      }
    };

    // Initial poll on mount
    pollCurrentlyPlaying();

    // Poll every 5 seconds for responsive track changes
    const pollInterval = setInterval(pollCurrentlyPlaying, 5000);

    return () => clearInterval(pollInterval);
  }, [currentTrack?.name]);

  // Poll for domain status every 30 seconds
  useEffect(() => {
    const pollDomains = async () => {
      try {
        const res = await fetch("/api/status");
        if (!res.ok) return;
        const data = await res.json();
        if (data.domains) {
          setDomains(data.domains);
        }
        setLastSync(new Date());
      } catch (err) {
        console.error("Failed to poll domains:", err);
      }
    };

    // Initial poll on mount
    pollDomains();

    // Poll every 30 seconds
    const pollInterval = setInterval(pollDomains, 30000);

    return () => clearInterval(pollInterval);
  }, []);

  async function checkStatus() {
    setChecking(true);
    try {
      const res = await fetch("/api/status?check=true");
      const data = await res.json();
      setDomains(data.domains);
      setLastSync(new Date());
    } catch (err) {
      console.error("Check failed:", err);
    } finally {
      setChecking(false);
    }
  }

  const workingCount = domains.filter(
    (d) => d.verified && d.dnsConfigured
  ).length;

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="border-b border-[var(--copper-border)] px-6 py-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-medium tracking-wide">
            <span className="text-[var(--copper-light)]">AUDIOSCAPER</span>
            <span className="text-[var(--text-muted)]">_SYSTEMS</span>
            <span className="text-[var(--text-muted)] text-xs ml-2 font-normal opacity-60">
              v1.0
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[var(--copper)] text-lg">✦</span>
        </div>
      </header>

      {/* Main content with waveform spanning between panels */}
      {/* Issue #36: Responsive layout - stack vertically on mobile */}
      <div className="flex flex-col md:flex-row h-[calc(100vh-41px)]">
        {/* Left Panel: SOURCE // AUDIO INPUT */}
        {/* Issue #36: Full width on mobile, fixed width on tablet+ */}
        {/* Issue #48: Clean three-section vertical layout */}
        <div className="w-full md:w-[380px] md:flex-shrink-0 flex flex-col bg-[var(--bg-panel)]">
          {/* Section header */}
          <div className="px-4 py-3 border-b border-[var(--copper-border)]">
            <h2 className="text-xs font-medium tracking-wider text-[var(--text-muted)]">
              SOURCE{" "}
              <span className="text-[var(--copper)]">{"//"}</span>{" "}
              AUDIO INPUT
            </h2>
          </div>

          {/* Section 1: Embedded Spotify Player */}
          <div className="flex-shrink-0 border-b border-[var(--copper-border)]">
            <div className="rounded overflow-hidden">
              <iframe
                src={`https://open.spotify.com/embed/playlist/${playlistId}?utm_source=generator&theme=0`}
                width="100%"
                height="352"
                frameBorder="0"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                title="Spotify Playlist"
              />
            </div>
          </div>

          {/* Section 2: Static Lyrics */}
          <div className="flex-1 min-h-0 border-b border-[var(--copper-border)]">
            <StaticLyrics
              trackName={currentTrack?.name || null}
              artistName={currentTrack?.artists || null}
            />
          </div>

          {/* Section 3: Status */}
          <div className="px-4 py-3 flex-shrink-0">
            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--status-live)]"
                  style={{ animation: "status-pulse 2s ease-in-out infinite" }}
                />
                <span className="text-[var(--text-muted)] uppercase tracking-wider">
                  {domains.length > 0
                    ? `${workingCount}/${domains.length} LIVE`
                    : "AWAITING"
                  }
                </span>
              </div>
              <span className="text-[var(--copper-border)]">|</span>
              <span className="text-[var(--text-muted)] uppercase tracking-wider">
                Sync:{" "}
                <span className="text-[var(--text-primary)]">
                  {lastSync ? formatTimeSince(lastSync) : "—"}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Center Waveform Bridge - pipeline connecting music to domains */}
        {/* Issue #36: Hidden on mobile, visible on tablet+ */}
        {/* Aligns with the bottom of the Spotify player section */}
        <div className="hidden md:block md:w-[140px] md:flex-shrink-0 bg-[var(--bg-primary)] relative">
          <div
            className="absolute left-0 right-0"
            style={{ top: "calc(45px + 352px - 2px)" }}
          >
            <WaveformVisualizer
              isActive={true}
              orientation="horizontal"
              frequencyData={frequencyData}
            />
          </div>
        </div>

        {/* Right Panel: MACHINERY // DOMAIN REGISTRY */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-panel)]">
          {/* Section header */}
          <div className="px-5 py-3 border-b border-[var(--copper-border)] flex items-center justify-between">
            <h2 className="text-xs font-medium tracking-wider text-[var(--text-muted)]">
              MACHINERY{" "}
              <span className="text-[var(--copper)]">{"//"}</span>{" "}
              DOMAIN REGISTRY & DEPLOYMENT
            </h2>
            <button
              onClick={checkStatus}
              disabled={checking}
              className="px-3 py-1 text-xs uppercase tracking-wider bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--copper)] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
            >
              {checking ? "Checking..." : "Refresh"}
            </button>
          </div>

          {/* Domain table */}
          <div className="flex-1 p-5 overflow-hidden flex flex-col gap-4">
            <DomainTable domains={domains} />

            {/* Log panel - realtime Supabase subscription */}
            <LogPanel maxHeight="140px" />
          </div>
        </div>
      </div>

      {/* Decorative corner elements */}
      <div className="fixed top-0 left-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M0 16 L0 0 L16 0" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
      <div className="fixed top-0 right-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M48 16 L48 0 L32 0" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
      <div className="fixed bottom-0 left-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M0 32 L0 48 L16 48" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
      <div className="fixed bottom-0 right-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M48 32 L48 48 L32 48" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
    </div>
  );
}
