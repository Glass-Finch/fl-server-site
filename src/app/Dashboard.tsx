"use client";

import { useState, useEffect } from "react";
import WaveformVisualizer from "./components/WaveformVisualizer";
import LogPanel from "./components/LogPanel";
import DomainTable from "./components/DomainTable";
import SyncedLyrics from "./components/SyncedLyrics";
import SpotifyPlayer from "./components/SpotifyPlayer";
import { useSimulatedAudio } from "../hooks/useAudioAnalyser";
import { useSpotifyPlayer } from "../hooks/useSpotifyPlayer";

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
}

function formatTimeSince(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

export default function Dashboard({ initialTracks, initialDomains }: Props) {
  const [domains, setDomains] = useState(initialDomains);
  const [checking, setChecking] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  // Spotify Web Playback SDK integration (Issue #26)
  const { state: playerState, controls: playerControls } = useSpotifyPlayer();

  // Current track for lyrics - from Spotify SDK when playing, or from polling
  const [currentTrack, setCurrentTrack] = useState<Track | null>(
    initialTracks.length > 0 ? initialTracks[0] : null
  );

  // Audio features for waveform animation (Issue #6, #14)
  const [audioFeatures, setAudioFeatures] = useState<AudioFeatures>({
    tempo: 120,
    energy: 0.5,
  });

  // Sync current track from Spotify SDK when available (Issue #26, #27)
  useEffect(() => {
    if (playerState.currentTrack) {
      setCurrentTrack({
        name: playerState.currentTrack.name,
        artists: playerState.currentTrack.artists,
        addedAt: new Date().toISOString(),
        spotifyUrl: null,
        trackId: playerState.currentTrack.id,
      });
    }
  }, [playerState.currentTrack]);

  // Simulated audio visualization based on track's audio features
  // Falls back to defaults when no features available
  // Issue #26.4: Now synced to actual playback position when playing
  // Issue #31: Use actual isPlaying state so waveform stops when paused
  const frequencyData = useSimulatedAudio(
    audioFeatures.tempo,
    audioFeatures.energy,
    playerState.isPlaying, // Issue #31: Was hardcoded true, now respects pause
    24,   // barCount - reduced for narrow center column
    playerState.isPlaying ? playerState.position : undefined  // Sync to playback when playing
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

  // Poll for track changes every 30 seconds (fixes #4: lyrics not syncing)
  useEffect(() => {
    const pollTracks = async () => {
      try {
        const res = await fetch("/api/status");
        if (!res.ok) return;
        const data = await res.json();
        if (data.tracks && data.tracks.length > 0) {
          const newTrack = data.tracks[0] as Track;
          // Only update if track name changed
          if (newTrack.name !== currentTrack?.name) {
            setCurrentTrack(newTrack);
          }
          // Also update domains
          if (data.domains) {
            setDomains(data.domains);
          }
          // Update last sync time on each successful poll
          setLastSync(new Date());
        }
      } catch (err) {
        console.error("Failed to poll tracks:", err);
      }
    };

    // Initial poll on mount
    pollTracks();

    // Poll every 30 seconds
    const pollInterval = setInterval(pollTracks, 30000);

    return () => clearInterval(pollInterval);
  }, [currentTrack?.name]);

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
        <div className="w-full md:w-[380px] md:flex-shrink-0 flex flex-col bg-[var(--bg-panel)] border-r border-[var(--copper-border)]">
          {/* Section header */}
          <div className="px-5 py-3 border-b border-[var(--copper-border)]">
            <h2 className="text-xs font-medium tracking-wider text-[var(--text-muted)]">
              SOURCE{" "}
              <span className="text-[var(--copper)]">{"//"}</span>{" "}
              AUDIO INPUT
            </h2>
          </div>

          {/* Custom Spotify Player (Issue #26 - replaces iframe) */}
          <div className="px-5 py-4 flex-shrink-0">
            <SpotifyPlayer
              state={playerState}
              controls={playerControls}
              playlist={initialTracks.map(t => ({
                name: t.name,
                artists: t.artists,
                trackId: t.trackId,
              }))}
              onPlayTrack={playerControls.playTrack}
            />
          </div>

          {/* Synced Lyrics Panel (Issue #26.2) */}
          <div className="px-5 py-2 flex-1 min-h-0 flex flex-col">
            <SyncedLyrics
              trackName={currentTrack?.name || null}
              artistName={currentTrack?.artists || null}
              position={playerState.position}
              isPlaying={playerState.isPlaying}
              maxHeight="calc(100% - 8px)"
            />
          </div>

          {/* Status footer */}
          <div className="px-5 py-4 border-t border-[var(--copper-border)]">
            <div className="flex items-center justify-between text-xs mb-3">
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--status-live)]"
                  style={{ animation: "status-pulse 2s ease-in-out infinite" }}
                />
                <span className="text-[var(--text-muted)] uppercase tracking-wider">
                  Monitoring:{" "}
                  <span className="text-[var(--text-primary)]">Active</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs mb-4">
              <span className="text-[var(--text-muted)] uppercase tracking-wider">
                Last Sync:{" "}
                <span className="text-[var(--text-primary)]">
                  {lastSync ? formatTimeSince(lastSync) : "—"}
                </span>
              </span>
            </div>

            {/* Status box */}
            <div className="border border-[var(--copper-border)] rounded p-3 bg-[var(--bg-elevated)]">
              <div className="text-xs text-[var(--text-muted)] uppercase tracking-wider mb-1">
                Status
              </div>
              <div className="text-xs text-[var(--copper-light)] font-mono">
                {domains.length > 0
                  ? `${workingCount}/${domains.length} DOMAINS LIVE`
                  : "AWAITING SIGNAL"
                }
              </div>
            </div>
          </div>
        </div>

        {/* Center Waveform Bridge - Horizontal Audio Pipeline */}
        {/* Issue #36: Hidden on mobile, visible on tablet+ */}
        <div className="hidden md:flex md:w-[140px] md:flex-shrink-0 flex-col items-center justify-center relative bg-[var(--bg-primary)]">
          {/* Pipeline label */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 text-[10px] text-[var(--text-muted)] uppercase tracking-widest opacity-60">
            SIGNAL
          </div>

          {/* Left connection point */}
          <div className="absolute left-0 top-1/2 -translate-y-1/2 flex items-center">
            <div className="w-3 h-3 rounded-full bg-[var(--copper-dark)] border-2 border-[var(--copper)]" />
            <div className="w-4 h-[2px] bg-gradient-to-r from-[var(--copper)] to-transparent" />
          </div>

          {/* Horizontal waveform - flows left to right like audio signal */}
          {/* Issue #6: Uses simulated audio driven by track's tempo/energy */}
          <div className="w-full px-6">
            <WaveformVisualizer
              isActive={true}
              barCount={32}
              orientation="horizontal"
              frequencyData={frequencyData}
              showAudioIndicator={true}
            />
          </div>

          {/* Right connection point with arrow */}
          <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center">
            <div className="w-4 h-[2px] bg-gradient-to-l from-[var(--copper)] to-transparent" />
            <div className="w-3 h-3 rounded-full bg-[var(--copper-dark)] border-2 border-[var(--copper)] relative">
              {/* Arrow indicator */}
              <svg
                className="absolute -right-3 top-1/2 -translate-y-1/2 w-2 h-2 text-[var(--copper)]"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            </div>
          </div>

          {/* Flow direction indicators */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 text-[var(--copper-dark)]">
            <span className="text-xs">›</span>
            <span className="text-xs">›</span>
            <span className="text-xs">›</span>
          </div>
        </div>

        {/* Right Panel: MACHINERY // DOMAIN REGISTRY */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-panel)] border-l border-[var(--copper-border)]">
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
