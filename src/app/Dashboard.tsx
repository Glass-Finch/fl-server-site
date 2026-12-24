"use client";

import { useState, useEffect } from "react";
import WaveformVisualizer from "./components/WaveformVisualizer";
import CommandLogPanel from "./components/CommandLogPanel";
import DomainTable from "./components/DomainTable";
import SyncedLyrics from "./components/SyncedLyrics";
import SpotifyPlayer from "./components/SpotifyPlayer";
import { useSimulatedAudio } from "../hooks/useAudioAnalyser";
import { useSpotifyPlayer } from "../hooks/useSpotifyPlayer";
import { formatRelativeTime } from "../lib/format";
import { getAudioFeatures, type AudioFeatures } from "../lib/reccobeats";

// Fade duration for waveform transition on track change
const FADE_DURATION_MS = 150;

export interface Track {
  name: string;
  artists: string;
  addedAt: string;
  spotifyUrl: string | null;
  trackId?: string;
}

export interface Domain {
  domain: string;
  trackName: string;
  costUsd: number;
  createdAt: string;
  registrar: "namesilo" | "namecheap";
  registered: boolean;
  vercelAdded: boolean;
  verified: boolean;
  dnsConfigured: boolean;
  disabled: boolean;
  redirectTo: string | null;
  error: string | null;
  dnsOk?: boolean;
  dnsIp?: string;
  httpOk?: boolean;
  httpStatus?: number;
}

interface Props {
  initialTracks: Track[];
  initialDomains: Domain[];
  authToken: string;
  playlistCover: string | null;
  playlistName: string | null;
}

export default function Dashboard({
  initialTracks,
  initialDomains,
  authToken,
  playlistCover,
  playlistName,
}: Props) {
  const [domains, setDomains] = useState(initialDomains);
  const [checking, setChecking] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  // Spotify Web Playback SDK integration
  const { state: playerState, controls: playerControls } = useSpotifyPlayer();

  // Current track for lyrics - only set when Spotify SDK reports a track
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);

  // Audio features for waveform animation
  const [audioFeatures, setAudioFeatures] = useState<AudioFeatures>({
    tempo: 120,
    energy: 0.5,
  });

  // Transition state for smooth fade on track change
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Sync current track from Spotify SDK when available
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

  // Pass playlist track IDs to the player hook for skip navigation (#170)
  // Note: playerControls.setPlaylist is stable (uses ref internally), safe to omit from deps
  useEffect(() => {
    if (playerState.isReady && initialTracks.length > 0) {
      const trackIds = initialTracks
        .map((t) => t.trackId)
        .filter((id): id is string => Boolean(id));
      playerControls.setPlaylist(trackIds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerState.isReady, initialTracks]);

  // Auto-select most recent playlist track when player is ready
  // This fires when: no track playing, OR current track is not in the playlist
  useEffect(() => {
    if (
      playerState.isReady &&
      playerState.deviceId &&
      !playerState.isConnecting &&
      initialTracks.length > 0
    ) {
      const playlistTrackIds = initialTracks
        .map((t) => t.trackId)
        .filter((id): id is string => Boolean(id));

      const currentTrackId = playerState.currentTrack?.id;
      const isCurrentTrackInPlaylist = currentTrackId && playlistTrackIds.includes(currentTrackId);

      // Auto-play if no track playing OR current track is not in the playlist
      if (!currentTrackId || !isCurrentTrackInPlaylist) {
        const firstTrack = initialTracks[0];
        if (firstTrack?.trackId) {
          void playerControls.playTrack(firstTrack.trackId);
        }
      }
    }
    // Only run once when player becomes ready (not on every track change)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerState.isReady, playerState.deviceId, playerState.isConnecting]);

  // Simulated audio visualization based on track's audio features
  // Synced to actual playback when playing
  const frequencyData = useSimulatedAudio(
    audioFeatures.tempo,
    audioFeatures.energy,
    playerState.isPlaying,
    24,
    playerState.isPlaying ? playerState.position : undefined
  );

  // Fetch audio features from ReccoBeats when track changes
  // Includes fade transition for smooth visual handoff
  const trackId = currentTrack?.trackId;
  useEffect(() => {
    if (!trackId) return;

    const controller = new AbortController();

    // Start fade-out transition
    setIsTransitioning(true);

    // Wait for fade-out, then fetch and fade back in
    const fadeOutTimer = setTimeout(() => {
      void (async () => {
        const features = await getAudioFeatures(trackId, controller.signal);
        if (!controller.signal.aborted) {
          setAudioFeatures(features);
          setIsTransitioning(false);
        }
      })();
    }, FADE_DURATION_MS);

    return () => {
      clearTimeout(fadeOutTimer);
      controller.abort();
    };
  }, [trackId]);

  // Update last sync time display
  const [, forceUpdate] = useState({});
  useEffect(() => {
    const interval = setInterval(() => forceUpdate({}), 1000);
    return () => clearInterval(interval);
  }, []);

  // Poll for domain status every 5 minutes (#70 - reduce API calls)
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

    void pollDomains();
    const pollInterval = setInterval(() => void pollDomains(), 300000); // 5 minutes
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

  const workingCount = domains.filter((d) => d.verified && d.dnsConfigured).length;

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-[var(--copper-border)] px-6 py-2 flex items-center justify-between bg-[var(--bg-primary)]">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-medium tracking-wide">
            <span className="text-[var(--copper-light)]">AUDIO</span>
            <span className="text-[var(--text-muted)]">_QUEENDOM</span>
            <span className="text-[var(--text-muted)] text-xs ml-2 font-normal opacity-60">
              v1.0
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <a
            href="/reconnect"
            className="px-2 py-0.5 text-xs uppercase tracking-wider bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded text-[var(--copper)] hover:text-[var(--copper-light)] hover:border-[var(--copper)] transition-all duration-200"
          >
            Reconnect Spotify
          </a>
          <span className="text-[var(--copper)] text-lg">✦</span>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-col md:flex-row h-[calc(100vh-41px)]">
        {/* Left Panel: SOURCE // AUDIO INPUT */}
        <div className="w-full md:w-[380px] md:min-w-[280px] flex flex-col bg-[var(--bg-panel)] md:border-r md:border-[var(--copper-border)]">
          {/* Section header */}
          <div className="flex-shrink-0 flex items-center gap-2 px-4 h-8 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
            <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
              SOURCE <span className="text-[var(--copper)]">{"//"}</span> AUDIO INPUT
            </span>
          </div>

          {/* Custom Spotify Player */}
          <div className="flex-shrink-0 border-b border-[var(--copper-border)]">
            <SpotifyPlayer
              state={playerState}
              controls={playerControls}
              playlist={initialTracks.map((t) => ({
                name: t.name,
                artists: t.artists,
                trackId: t.trackId,
                addedAt: t.addedAt,
              }))}
              onPlayTrack={(trackId) => void playerControls.playTrack(trackId)}
              playlistCover={playlistCover}
              playlistName={playlistName}
            />
          </div>

          {/* Synced Lyrics */}
          <div className="flex-1 min-h-0 flex flex-col border-b border-[var(--copper-border)]">
            {playerState.isReady ? (
              <SyncedLyrics
                trackName={currentTrack?.name || null}
                artistName={currentTrack?.artists || null}
                position={playerState.position}
                isPlaying={playerState.isPlaying}
              />
            ) : (
              <div className="h-full flex flex-col">
                <div className="flex-shrink-0 flex items-center gap-2 px-4 h-8 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
                  <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    LYRICS
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center text-[var(--text-muted)] text-sm italic">
                  Waiting for player...
                </div>
              </div>
            )}
          </div>

          {/* Status */}
          <div className="px-4 py-3 flex-shrink-0">
            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--status-live)]"
                  style={{ animation: "status-pulse 2s ease-in-out infinite" }}
                />
                <span className="text-[var(--text-muted)] uppercase tracking-wider">
                  {domains.length > 0 ? `${workingCount}/${domains.length} LIVE` : "AWAITING"}
                </span>
              </div>
              <span className="text-[var(--copper-border)]">|</span>
              <span className="text-[var(--text-muted)] uppercase tracking-wider">
                Sync:{" "}
                <span className="text-[var(--text-primary)]">
                  {lastSync ? formatRelativeTime(lastSync) : "—"}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Center Waveform Bridge */}
        <div className="h-10 md:h-auto md:w-[140px] md:min-w-[100px] bg-[var(--bg-primary)] relative overflow-hidden md:overflow-visible">
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-16 md:h-40 overflow-visible">
            <WaveformVisualizer
              frequencyData={frequencyData}
              isTransitioning={isTransitioning}
              isPlaying={playerState.isPlaying}
            />
          </div>
        </div>

        {/* Right Panel: MACHINERY // DOMAIN REGISTRY */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-panel)] md:border-l md:border-[var(--copper-border)]">
          {/* Section header */}
          <div className="flex-shrink-0 flex items-center justify-between px-4 h-8 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
            <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
              MACHINERY <span className="text-[var(--copper)]">{"//"}</span> DOMAIN REGISTRY
            </span>
            <button
              onClick={() => void checkStatus()}
              disabled={checking}
              className="px-2 py-0.5 text-xs uppercase tracking-wider bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded text-[var(--copper)] hover:text-[var(--copper-light)] hover:border-[var(--copper)] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
            >
              {checking ? "..." : "Refresh"}
            </button>
          </div>

          {/* Domain table */}
          <div className="flex-1 overflow-hidden flex flex-col">
            <DomainTable
              domains={domains}
              authToken={authToken}
              onActionComplete={() => void checkStatus()}
            />
          </div>

          {/* Command Log */}
          <div className="flex-shrink-0 border-t border-[var(--copper-border)]">
            <CommandLogPanel authToken={authToken} maxHeight="160px" domains={domains} />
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
