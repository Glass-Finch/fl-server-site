/**
 * SpotifyPlayer Component
 *
 * Custom Spotify player using Web Playback SDK.
 * Replaces the Spotify embed iframe with native controls.
 *
 * Issue #26.1: Spotify Player Hook + Component
 */

"use client";

import { useCallback, useState, useRef, useEffect } from "react";
import type { PlaybackState, PlayerControls } from "@/hooks/useSpotifyPlayer";
import { formatRelativeTime, formatFullTimestamp } from "@/lib/format";

interface PlaylistTrack {
  name: string;
  artists: string;
  trackId?: string;
  duration?: number;
  addedAt?: string; // ISO timestamp for display
}

interface SpotifyPlayerProps {
  state: PlaybackState;
  controls: PlayerControls;
  playlist?: PlaylistTrack[];
  onPlayTrack?: (trackId: string) => void;
  playlistCover?: string | null;
  playlistName?: string | null;
}

function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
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
  const [showVolumePopup, setShowVolumePopup] = useState(false);
  const volumeRef = useRef<HTMLDivElement>(null);

  // Close volume popup when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (volumeRef.current && !volumeRef.current.contains(e.target as Node)) {
        setShowVolumePopup(false);
      }
    };

    if (showVolumePopup) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showVolumePopup]);

  const handleSeek = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newPosition = parseInt(e.target.value, 10);
      void controls.seek(newPosition);
    },
    [controls]
  );

  const handleVolume = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newVolume = parseFloat(e.target.value);
      void controls.setVolume(newVolume);
    },
    [controls]
  );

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
          {/* Skip previous */}
          <button
            onClick={() => void controls.skipPrevious()}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors"
            title="Previous"
            aria-label="Previous track"
          >
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
            </svg>
          </button>

          {/* Play/Pause */}
          <button
            onClick={() => void controls.togglePlay()}
            className="p-3 bg-[var(--copper)] hover:bg-[var(--copper-light)] rounded-full text-[var(--bg-primary)] transition-colors"
            title={isPlaying ? "Pause" : "Play"}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? (
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          {/* Skip next */}
          <button
            onClick={() => void controls.skipNext()}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors"
            title="Next"
            aria-label="Next track"
          >
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
            </svg>
          </button>

          {/* Shuffle button */}
          <button
            onClick={() => void controls.toggleShuffle()}
            className={`p-2 transition-colors ${
              shuffle
                ? "text-[var(--copper)]"
                : "text-[var(--text-muted)] hover:text-[var(--copper)]"
            }`}
            title={shuffle ? "Shuffle on" : "Shuffle off"}
            aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />
            </svg>
          </button>

          {/* Repeat button */}
          <button
            onClick={() => void controls.cycleRepeat()}
            className={`p-2 transition-colors relative ${
              repeatMode !== "off"
                ? "text-[var(--copper)]"
                : "text-[var(--text-muted)] hover:text-[var(--copper)]"
            }`}
            title={`Repeat: ${repeatMode}`}
            aria-label={`Repeat mode: ${repeatMode}`}
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
            </svg>
            {repeatMode === "track" && (
              <span className="absolute -top-0.5 -right-0.5 text-[8px] font-bold text-[var(--copper)]">
                1
              </span>
            )}
          </button>

          {/* Volume control - vertical popup */}
          <div ref={volumeRef} className="relative">
            <button
              onClick={() => setShowVolumePopup(!showVolumePopup)}
              className="p-2 text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors"
              title="Volume"
              aria-label="Volume control"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                {volume === 0 ? (
                  <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" />
                ) : volume < 0.5 ? (
                  <path d="M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z" />
                ) : (
                  <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
                )}
              </svg>
            </button>

            {/* Vertical volume slider popup */}
            {showVolumePopup && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-3 bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded-lg shadow-lg z-50">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={handleVolume}
                  aria-label="Volume"
                  className="h-24 w-2 appearance-none bg-[var(--bg-elevated)] rounded-full cursor-pointer"
                  style={{
                    writingMode: "vertical-lr",
                    direction: "rtl",
                    background: `linear-gradient(to top, var(--copper) 0%, var(--copper) ${volume * 100}%, var(--bg-elevated) ${volume * 100}%, var(--bg-elevated) 100%)`,
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Progress bar */}
      <div className="px-4 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--text-muted)] tabular-nums w-10 text-right">
            {formatTime(position)}
          </span>

          <input
            type="range"
            min={0}
            max={duration || 100}
            value={position}
            onChange={handleSeek}
            aria-label="Seek position"
            className="flex-1 h-1 appearance-none bg-[var(--bg-elevated)] rounded-full cursor-pointer
              [&::-webkit-slider-thumb]:appearance-none
              [&::-webkit-slider-thumb]:w-3
              [&::-webkit-slider-thumb]:h-3
              [&::-webkit-slider-thumb]:rounded-full
              [&::-webkit-slider-thumb]:bg-[var(--copper)]
              [&::-webkit-slider-thumb]:cursor-pointer
              [&::-webkit-slider-thumb]:hover:bg-[var(--copper-light)]
              [&::-moz-range-thumb]:w-3
              [&::-moz-range-thumb]:h-3
              [&::-moz-range-thumb]:rounded-full
              [&::-moz-range-thumb]:bg-[var(--copper)]
              [&::-moz-range-thumb]:border-0
              [&::-moz-range-thumb]:cursor-pointer"
            style={{
              background: `linear-gradient(to right, var(--copper) 0%, var(--copper) ${(position / (duration || 1)) * 100}%, var(--bg-elevated) ${(position / (duration || 1)) * 100}%, var(--bg-elevated) 100%)`,
            }}
          />

          <span className="text-xs text-[var(--text-muted)] tabular-nums w-10">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Mini Playlist */}
      {playlist.length > 0 && (
        <div className="border-t border-[var(--copper-border)]">
          <div className="flex-shrink-0 flex items-center gap-2 px-4 py-2 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
            <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] flex-shrink-0">
              PLAYLIST
            </span>
            {playlistName && (
              <span className="text-xs text-[var(--copper)] truncate">{playlistName}</span>
            )}
          </div>
          <div className="max-h-[144px] overflow-y-auto">
            {playlist.map((track, index) => {
              const isCurrentTrack = currentTrack?.id === track.trackId;
              return (
                <button
                  key={track.trackId || index}
                  onClick={() => {
                    if (!track.trackId) return;
                    // If clicking the current track, toggle play/pause instead of restarting
                    if (currentTrack?.id === track.trackId) {
                      void controls.togglePlay();
                    } else {
                      onPlayTrack?.(track.trackId);
                    }
                  }}
                  disabled={!track.trackId}
                  className={`
                    w-full px-3 py-1.5 flex items-center gap-3 text-left transition-colors
                    ${
                      isCurrentTrack
                        ? "bg-[var(--bg-elevated)]"
                        : "hover:bg-[var(--bg-elevated)] hover:bg-opacity-50"
                    }
                    disabled:cursor-default
                  `}
                >
                  {/* Playing indicator or track number */}
                  <span className="w-4 text-xs text-[var(--text-muted)] tabular-nums flex-shrink-0">
                    {isCurrentTrack ? (
                      <span className="text-[var(--copper)]">{isPlaying ? "⏸" : "▶"}</span>
                    ) : (
                      index + 1
                    )}
                  </span>

                  {/* Track info */}
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-xs truncate ${isCurrentTrack ? "text-[var(--copper)]" : "text-[var(--text-primary)]"}`}
                    >
                      {track.name}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">{track.artists}</p>
                  </div>

                  {/* Added timestamp */}
                  {track.addedAt && (
                    <span
                      className="text-xs text-[var(--text-muted)] opacity-60 flex-shrink-0"
                      title={formatFullTimestamp(track.addedAt)}
                    >
                      {formatRelativeTime(track.addedAt)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
