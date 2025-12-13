/**
 * SyncedLyrics Component
 *
 * Karaoke-style lyrics display with position-based highlighting.
 * Auto-scrolls to keep the current line centered.
 *
 * Issue #26.2: Synced Lyrics Display
 * Issue #33: Uses shared useFetchLyrics hook
 */

"use client";

import { useEffect, useRef } from "react";
import { useLyricSync, type ParsedLine } from "@/hooks/useLyricSync";
import { useFetchLyrics } from "@/hooks/useFetchLyrics";

interface SyncedLyricsProps {
  trackName: string | null;
  artistName: string | null;
  position: number; // Current playback position in ms
  isPlaying: boolean;
}

export default function SyncedLyrics({
  trackName,
  artistName,
  position,
  isPlaying,
}: SyncedLyricsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const currentLineRef = useRef<HTMLDivElement>(null);

  // Fetch lyrics using shared hook (Issue #33)
  const { lyricsData, isLoading, error } = useFetchLyrics(trackName, artistName);

  // Use lyric sync hook
  const { lines, currentIndex, currentLine } = useLyricSync(
    lyricsData?.syncedLyrics || null,
    position
  );

  // Auto-scroll to current line
  useEffect(() => {
    if (currentLineRef.current && containerRef.current) {
      currentLineRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [currentIndex]);

  // Determine if we have synced lyrics
  const hasSyncedLyrics = lines.length > 0;

  // No track selected
  if (!trackName) {
    return (
      <div
        className="lyrics-container h-full flex flex-col rounded-sm overflow-hidden"
      >
        <div className="flex-shrink-0 px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
          <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
            LYRICS:
          </span>
        </div>
        <div className="flex-1 min-h-0 p-4 flex items-center justify-center text-[var(--text-muted)] italic text-sm">
          Select a track to view lyrics...
        </div>
      </div>
    );
  }

  return (
    <div
      className="lyrics-container h-full flex flex-col rounded-sm overflow-hidden"
    >
      {/* Header */}
      <div className="flex-shrink-0 flex items-center justify-between px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] flex-shrink-0">
            LYRICS:
          </span>
          {lyricsData?.trackName && (
            <span className="text-xs text-[var(--copper)] truncate">
              {lyricsData.trackName}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {hasSyncedLyrics && (
            <span className="text-xs text-[var(--status-live)] opacity-80">
              SYNC
            </span>
          )}
          <span className="text-xs text-[var(--text-muted)] opacity-50 flex-shrink-0">
            LRCLIB
          </span>
        </div>
      </div>

      {/* Content */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-y-auto p-4"
      >
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <div
                className="w-2 h-2 rounded-full bg-[var(--copper)]"
                style={{ animation: "status-pulse 2s ease-in-out infinite" }}
              />
              <span className="text-sm italic">Searching for lyrics...</span>
            </div>
          </div>
        ) : error ? (
          <div className="text-center py-8">
            <p className="text-[var(--text-muted)] text-sm italic">{error}</p>
            <p className="text-xs text-[var(--copper-dark)] mt-2">
              {trackName} {artistName && `by ${artistName}`}
            </p>
          </div>
        ) : lyricsData?.instrumental ? (
          <div className="text-center py-8">
            <p className="text-[var(--copper)] text-sm">
              ♪ Instrumental Track ♪
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-2">
              {lyricsData.trackName} by {lyricsData.artistName}
            </p>
          </div>
        ) : hasSyncedLyrics ? (
          // Synced lyrics display with highlighting
          <>
            {/* Track info header - matches plain lyrics format */}
            <div className="mb-4 pb-3 border-b border-[var(--copper-border)]">
              <h3 className="text-sm font-medium text-[var(--text-primary)] truncate">
                {lyricsData?.trackName}
              </h3>
              <p className="text-xs text-[var(--copper)] truncate">
                {lyricsData?.artistName}
              </p>
              {lyricsData?.albumName && (
                <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {lyricsData.albumName}
                </p>
              )}
            </div>
            <div className="space-y-2">
              {lines.map((line: ParsedLine, index: number) => {
              const isCurrent = index === currentIndex;
              const isNear = Math.abs(index - currentIndex) <= 2;

              return (
                <div
                  key={`${line.time}-${index}`}
                  ref={isCurrent ? currentLineRef : null}
                  className={`
                    py-1 px-2 rounded transition-all duration-300 font-mono text-sm
                    ${isCurrent
                      ? "text-[var(--copper-light)] bg-[var(--bg-elevated)]"
                      : isNear
                        ? "text-[var(--text-muted)]"
                        : "text-[var(--text-muted)] opacity-50"
                    }
                  `}
                  style={isCurrent ? {
                    textShadow: "0 0 8px var(--copper-glow)",
                    fontSize: "1.05em",
                  } : undefined}
                >
                  {line.text || "♪"}
                </div>
              );
            })}
            </div>
          </>
        ) : lyricsData?.lyrics ? (
          // Plain lyrics fallback
          <div className="lyrics-text">
            <div className="mb-4 pb-3 border-b border-[var(--copper-border)]">
              <h3 className="text-sm font-medium text-[var(--text-primary)] truncate">
                {lyricsData.trackName}
              </h3>
              <p className="text-xs text-[var(--copper)] truncate">
                {lyricsData.artistName}
              </p>
              {lyricsData.albumName && (
                <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {lyricsData.albumName}
                </p>
              )}
            </div>
            <pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-primary)] leading-relaxed">
              {lyricsData.lyrics}
            </pre>
          </div>
        ) : (
          <div className="text-center py-8">
            <p className="text-[var(--text-muted)] text-sm italic">
              No lyrics available
            </p>
            <p className="text-xs text-[var(--copper-dark)] mt-2">
              {trackName} {artistName && `by ${artistName}`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
