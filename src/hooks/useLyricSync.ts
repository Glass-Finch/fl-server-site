/**
 * useLyricSync Hook
 *
 * Synchronizes playback position with synced lyrics.
 * Uses binary search for efficient line lookup.
 *
 * Issue #26.2: Synced Lyrics Display
 */

"use client";

import { useMemo } from "react";
import { parseSyncedLyrics } from "@/lib/lrclib";

export interface ParsedLine {
  time: number; // Time in milliseconds
  text: string;
}

export interface LyricSyncState {
  lines: ParsedLine[];
  currentIndex: number;
  currentLine: string | null;
  nextLine: string | null;
  prevLine: string | null;
}

/**
 * Find the current lyric line index using binary search.
 * Returns the index of the line that should be displayed at the given position.
 */
function findCurrentLineIndex(lines: ParsedLine[], position: number): number {
  if (lines.length === 0) return -1;

  // Binary search to find the line at or before the current position
  let left = 0;
  let right = lines.length - 1;

  // If position is before first line
  if (position < lines[0].time) {
    return -1;
  }

  // If position is after last line
  if (position >= lines[lines.length - 1].time) {
    return lines.length - 1;
  }

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    const currentTime = lines[mid].time;
    const nextTime = mid + 1 < lines.length ? lines[mid + 1].time : Infinity;

    if (position >= currentTime && position < nextTime) {
      return mid;
    } else if (position < currentTime) {
      right = mid - 1;
    } else {
      left = mid + 1;
    }
  }

  return left;
}

/**
 * Hook to sync playback position with lyric lines.
 *
 * @param syncedLyrics - Raw LRC format string from LRCLIB
 * @param position - Current playback position in milliseconds
 * @returns LyricSyncState with current, previous, and next lines
 */
export function useLyricSync(
  syncedLyrics: string | null,
  position: number
): LyricSyncState {
  // Parse lyrics once when they change
  const lines = useMemo(() => {
    if (!syncedLyrics) return [];
    return parseSyncedLyrics(syncedLyrics);
  }, [syncedLyrics]);

  // Find current line based on position
  const currentIndex = useMemo(() => {
    return findCurrentLineIndex(lines, position);
  }, [lines, position]);

  // Get surrounding lines
  const currentLine = currentIndex >= 0 && currentIndex < lines.length
    ? lines[currentIndex].text
    : null;

  const prevLine = currentIndex > 0
    ? lines[currentIndex - 1].text
    : null;

  const nextLine = currentIndex >= 0 && currentIndex + 1 < lines.length
    ? lines[currentIndex + 1].text
    : null;

  return {
    lines,
    currentIndex,
    currentLine,
    prevLine,
    nextLine,
  };
}
