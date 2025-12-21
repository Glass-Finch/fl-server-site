/**
 * PlaylistView Component
 *
 * Mini playlist view for Spotify player with track list.
 * Extracted from SpotifyPlayer.tsx.
 */

"use client";

import { formatRelativeTime, formatFullTimestamp } from "@/lib/format";

export interface PlaylistTrack {
  name: string;
  artists: string;
  trackId?: string;
  duration?: number;
  addedAt?: string;
}

export interface PlaylistViewProps {
  playlist: PlaylistTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  playlistName: string | null;
  onTrackClick: (trackId: string) => void;
  onTogglePlay: () => void;
}

export default function PlaylistView({
  playlist,
  currentTrackId,
  isPlaying,
  playlistName,
  onTrackClick,
  onTogglePlay,
}: PlaylistViewProps) {
  if (playlist.length === 0) {
    return null;
  }

  return (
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
          const isCurrentTrack = currentTrackId === track.trackId;
          return (
            <button
              key={track.trackId ?? `track-${index}-${track.name}`}
              onClick={() => {
                if (!track.trackId) return;
                if (currentTrackId === track.trackId) {
                  onTogglePlay();
                } else {
                  onTrackClick(track.trackId);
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
  );
}
