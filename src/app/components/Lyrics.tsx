/**
 * Lyrics Component
 *
 * Clean, state-machine based lyrics display.
 * Renders different UI based on lyrics status.
 *
 * Features:
 * - No CSS transitions (instant updates)
 * - Auto-scroll to current line
 * - Accessible with ARIA labels
 *
 * Replaces: SyncedLyrics, LyricsPanel
 *
 * Issues: #50, #51, #52
 */

"use client";

import { useEffect, useRef } from "react";
import { useLyrics } from "@/hooks/useLyrics";
import type { LyricLine } from "@/types/lyrics";

interface LyricsProps {
  trackId: string | null;
  trackName: string | null;
  artistName: string | null;
  position: number;
}

export function Lyrics({
  trackId,
  trackName,
  artistName,
  position,
}: LyricsProps) {
  const { status, lines, currentLineIndex, plainText, error } = useLyrics({
    trackId,
    trackName,
    artistName,
    position,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const currentLineRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to current line
  useEffect(() => {
    if (currentLineRef.current && containerRef.current) {
      currentLineRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [currentLineIndex]);

  // Determine header badge
  const showSyncBadge = status === "synced";

  return (
    <div
      className="flex flex-col h-full overflow-hidden"
      role="region"
      aria-label="Lyrics"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
            LYRICS
          </span>
          {showSyncBadge && (
            <span className="text-xs text-[var(--status-live)] opacity-80">
              SYNC
            </span>
          )}
        </div>
        <span className="text-xs text-[var(--text-muted)] opacity-50">
          LRCLIB
        </span>
      </div>

      {/* Content - renders based on status */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-4 pb-4"
      >
        {status === "idle" && <IdleState />}
        {status === "loading" && <LoadingState />}
        {status === "synced" && (
          <SyncedLyricsView
            lines={lines}
            currentLineIndex={currentLineIndex}
            currentLineRef={currentLineRef}
          />
        )}
        {status === "plain" && <PlainLyricsView text={plainText} />}
        {status === "instrumental" && <InstrumentalState trackName={trackName} artistName={artistName} />}
        {status === "not_found" && <NotFoundState trackName={trackName} artistName={artistName} />}
        {status === "error" && <ErrorState message={error} trackName={trackName} artistName={artistName} />}
      </div>
    </div>
  );
}

// ============================================================================
// Sub-components for each state
// ============================================================================

function IdleState() {
  return (
    <div className="flex items-center justify-center h-full text-[var(--text-muted)] italic text-sm">
      Select a track to view lyrics...
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="flex items-center gap-2 text-[var(--text-muted)]">
        <div
          className="w-2 h-2 rounded-full bg-[var(--copper)]"
          style={{ animation: "status-pulse 2s ease-in-out infinite" }}
        />
        <span className="text-sm italic">Searching for lyrics...</span>
      </div>
    </div>
  );
}

interface SyncedLyricsViewProps {
  lines: LyricLine[];
  currentLineIndex: number;
  currentLineRef: React.RefObject<HTMLDivElement>;
}

function SyncedLyricsView({ lines, currentLineIndex, currentLineRef }: SyncedLyricsViewProps) {
  return (
    <div className="space-y-1" role="list" aria-label="Synced lyrics">
      {lines.map((line, index) => {
        const isCurrent = index === currentLineIndex;
        const isNear = Math.abs(index - currentLineIndex) <= 2;

        return (
          <div
            key={`${line.time}-${index}`}
            ref={isCurrent ? currentLineRef : null}
            role="listitem"
            aria-current={isCurrent ? "true" : undefined}
            className={`
              py-1 px-2 rounded font-mono text-sm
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
            {line.text || "\u266A"}
          </div>
        );
      })}
    </div>
  );
}

interface PlainLyricsViewProps {
  text: string | null;
}

function PlainLyricsView({ text }: PlainLyricsViewProps) {
  if (!text) return <NotFoundState trackName={null} artistName={null} />;

  return (
    <pre
      className="whitespace-pre-wrap font-mono text-xs text-[var(--text-primary)] leading-relaxed"
      role="article"
      aria-label="Plain lyrics"
    >
      {text}
    </pre>
  );
}

interface TrackInfoProps {
  trackName: string | null;
  artistName: string | null;
}

function InstrumentalState({ trackName, artistName }: TrackInfoProps) {
  return (
    <div className="text-center py-8">
      <p className="text-[var(--copper)] text-sm">
        {"\u266A"} Instrumental Track {"\u266A"}
      </p>
      {trackName && (
        <p className="text-xs text-[var(--text-muted)] mt-2">
          {trackName} {artistName && `by ${artistName}`}
        </p>
      )}
    </div>
  );
}

function NotFoundState({ trackName, artistName }: TrackInfoProps) {
  return (
    <div className="text-center py-8">
      <p className="text-[var(--text-muted)] text-sm italic">
        No lyrics available
      </p>
      {trackName && (
        <p className="text-xs text-[var(--copper-dark)] mt-2">
          {trackName} {artistName && `by ${artistName}`}
        </p>
      )}
    </div>
  );
}

interface ErrorStateProps extends TrackInfoProps {
  message: string | null;
}

function ErrorState({ message, trackName, artistName }: ErrorStateProps) {
  return (
    <div className="text-center py-8">
      <p className="text-[var(--text-muted)] text-sm italic">
        {message || "Failed to load lyrics"}
      </p>
      {trackName && (
        <p className="text-xs text-[var(--copper-dark)] mt-2">
          {trackName} {artistName && `by ${artistName}`}
        </p>
      )}
    </div>
  );
}
