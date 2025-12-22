/**
 * SpotifyPlayer Component
 *
 * Custom Spotify player using Web Playback SDK.
 * Replaces the Spotify embed iframe with native controls.
 *
 * Issue #26.1: Spotify Player Hook + Component
 */

"use client";

import type { PlaybackState, PlayerControls as PlayerControlsType } from "@/hooks/useSpotifyPlayer";
import PlayerControls from "./player/PlayerControls";
import VolumeControl from "./player/VolumeControl";
import ProgressBar from "./player/ProgressBar";
import PlaylistView, { type PlaylistTrack } from "./player/PlaylistView";

interface SpotifyPlayerProps {
  state: PlaybackState;
  controls: PlayerControlsType;
  playlist?: PlaylistTrack[];
  onPlayTrack?: (trackId: string) => void;
  playlistCover?: string | null;
  playlistName?: string | null;
}

export default function SpotifyPlayer({
  state,
  controls,
  playlist = [],
  onPlayTrack,
  playlistCover,
  playlistName,
}: SpotifyPlayerProps) {
  const {
    currentTrack,
    isPlaying,
    isConnecting,
    isReady,
    position,
    duration,
    volume,
    shuffle,
    repeatMode,
    error,
    deviceId,
  } = state;

  // Connecting state
  if (isConnecting) {
    return (
      <div className="rounded-sm bg-[var(--bg-panel)]">
        <div className="px-4 py-8 flex flex-col items-center justify-center gap-3">
          <div
            className="w-3 h-3 rounded-full bg-[var(--copper)]"
            style={{ animation: "status-pulse 2s ease-in-out infinite" }}
          />
          <span className="text-sm text-[var(--text-muted)]">Connecting to Spotify...</span>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="rounded-sm bg-[var(--bg-panel)]">
        <div className="px-4 py-8 flex flex-col items-center justify-center gap-3">
          <span className="text-sm text-[var(--status-failed)]">{error}</span>
          {error.includes("Premium") && (
            <span className="text-xs text-[var(--text-muted)]">
              Spotify Premium is required for playback
            </span>
          )}
        </div>
      </div>
    );
  }

  // Connected but nothing playing
  if (isReady && !currentTrack) {
    return (
      <div className="rounded-sm bg-[var(--bg-panel)]">
        <div className="px-4 py-8 flex flex-col items-center justify-center gap-3">
          <span className="text-sm text-[var(--text-muted)]">No track playing</span>
          {deviceId && (
            <button
              onClick={() => void controls.transferPlayback()}
              className="px-4 py-2 text-xs uppercase tracking-wider bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded text-[var(--copper)] hover:text-[var(--copper-light)] hover:border-[var(--copper)] transition-all duration-200"
            >
              Listen Here
            </button>
          )}
          <span className="text-xs text-[var(--text-muted)] opacity-60">
            Start playback from Spotify app
          </span>
        </div>
      </div>
    );
  }

  // Playing state
  return (
    <div className="rounded-sm bg-[var(--bg-panel)] overflow-hidden">
      {/* Track info row */}
      <div className="p-4 flex gap-4">
        {/* Playlist cover (static, doesn't change with track) */}
        {playlistCover ? (
          <img
            src={playlistCover}
            alt="Playlist cover"
            className="w-16 h-16 rounded shadow-[0_0_15px_rgba(184,115,51,0.5)] object-cover flex-shrink-0"
          />
        ) : (
          <div className="w-16 h-16 rounded shadow-[0_0_15px_rgba(184,115,51,0.5)] bg-[var(--bg-elevated)] flex items-center justify-center flex-shrink-0">
            <span className="text-2xl text-[var(--copper-dark)]">♪</span>
          </div>
        )}

        {/* Track details */}
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <h3 className="text-sm font-medium text-[var(--text-primary)] truncate">
            {currentTrack?.name || "Unknown Track"}
          </h3>
          <p className="text-xs text-[var(--copper)] truncate">
            {currentTrack?.artists || "Unknown Artist"}
          </p>
        </div>
      </div>

      {/* Controls row */}
      <div className="px-4 pb-2">
        <div className="flex items-center justify-center gap-4">
          <PlayerControls
            isPlaying={isPlaying}
            shuffle={shuffle}
            repeatMode={repeatMode}
            onSkipPrevious={() => void controls.skipPrevious()}
            onTogglePlay={() => void controls.togglePlay()}
            onSkipNext={() => void controls.skipNext()}
            onToggleShuffle={() => void controls.toggleShuffle()}
            onCycleRepeat={() => void controls.cycleRepeat()}
          />
          <VolumeControl volume={volume} onVolumeChange={(v) => void controls.setVolume(v)} />
        </div>
      </div>

      {/* Progress bar */}
      <ProgressBar
        position={position}
        duration={duration}
        onSeek={(pos) => void controls.seek(pos)}
      />

      {/* Mini Playlist */}
      <PlaylistView
        playlist={playlist}
        currentTrackId={currentTrack?.id || null}
        isPlaying={isPlaying}
        playlistName={playlistName ?? null}
        onTrackClick={(trackId) => onPlayTrack?.(trackId)}
        onTogglePlay={() => void controls.togglePlay()}
      />
    </div>
  );
}
