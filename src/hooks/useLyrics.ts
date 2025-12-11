/**
 * useLyrics Hook
 *
 * Single source of truth for lyrics state management.
 * Handles fetching, parsing, and position-based line selection.
 *
 * Features:
 * - Explicit state machine with clear transitions
 * - useReducer for atomic state updates
 * - AbortController cancels stale requests
 * - trackId-based deduplication (falls back to name)
 * - Binary search for efficient position lookup
 *
 * Replaces: useFetchLyrics + useLyricSync
 *
 * Issues: #50, #51, #52
 */

"use client";

import { useReducer, useEffect, useRef } from "react";
import { parseSyncedLyrics } from "@/lib/lrclib";
import type { LyricLine, LyricsStatus } from "@/types/lyrics";

// ============================================================================
// Types
// ============================================================================

interface UseLyricsProps {
  trackId: string | null;
  trackName: string | null;
  artistName: string | null;
  position: number; // Current playback position in ms
}

interface UseLyricsReturn {
  status: LyricsStatus;
  lines: LyricLine[];
  currentLineIndex: number;
  plainText: string | null;
  error: string | null;
}

interface State {
  status: LyricsStatus;
  trackKey: string | null; // Unique key for current track
  lines: LyricLine[];
  plainText: string | null;
  currentLineIndex: number;
  error: string | null;
}

type Action =
  | { type: "RESET" }
  | { type: "FETCH_START"; trackKey: string }
  | { type: "FETCH_SUCCESS"; lines: LyricLine[]; plainText: string | null }
  | { type: "FETCH_INSTRUMENTAL" }
  | { type: "FETCH_NOT_FOUND" }
  | { type: "FETCH_ERROR"; error: string }
  | { type: "UPDATE_POSITION"; index: number };

// ============================================================================
// Reducer
// ============================================================================

const initialState: State = {
  status: "idle",
  trackKey: null,
  lines: [],
  plainText: null,
  currentLineIndex: -1,
  error: null,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "RESET":
      return { ...initialState };

    case "FETCH_START":
      // Reset everything and start loading
      return {
        ...initialState,
        status: "loading",
        trackKey: action.trackKey,
      };

    case "FETCH_SUCCESS":
      // Determine if we have synced or plain lyrics
      const hasSynced = action.lines.length > 0;
      const hasPlain = action.plainText && action.plainText.length > 0;

      if (!hasSynced && !hasPlain) {
        return { ...state, status: "not_found" };
      }

      return {
        ...state,
        status: hasSynced ? "synced" : "plain",
        lines: action.lines,
        plainText: action.plainText,
        currentLineIndex: -1, // Will be updated by position effect
      };

    case "FETCH_INSTRUMENTAL":
      return { ...state, status: "instrumental" };

    case "FETCH_NOT_FOUND":
      return { ...state, status: "not_found" };

    case "FETCH_ERROR":
      return { ...state, status: "error", error: action.error };

    case "UPDATE_POSITION":
      // Only update if index actually changed
      if (state.currentLineIndex === action.index) {
        return state;
      }
      return { ...state, currentLineIndex: action.index };

    default:
      return state;
  }
}

// ============================================================================
// Binary Search
// ============================================================================

/**
 * Find the current lyric line index using binary search.
 * Returns -1 if position is before first line.
 */
function findLineIndex(lines: LyricLine[], position: number): number {
  if (lines.length === 0) return -1;

  // Position before first line
  if (position < lines[0].time) return -1;

  // Position after last line
  if (position >= lines[lines.length - 1].time) {
    return lines.length - 1;
  }

  // Binary search
  let left = 0;
  let right = lines.length - 1;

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

// ============================================================================
// Hook
// ============================================================================

export function useLyrics({
  trackId,
  trackName,
  artistName,
  position,
}: UseLyricsProps): UseLyricsReturn {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);

  // Create a stable key for track deduplication
  // Prefer trackId (unique), fall back to name|artist
  const trackKey = trackId || (trackName ? `${trackName}|${artistName || ""}` : null);

  // -------------------------------------------------------------------------
  // Effect: Fetch lyrics when track changes
  // -------------------------------------------------------------------------
  useEffect(() => {
    // Cancel any in-flight request
    abortRef.current?.abort();

    // No track = reset to idle
    if (!trackKey || !trackName) {
      dispatch({ type: "RESET" });
      return;
    }

    // Start new fetch
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: "FETCH_START", trackKey });

    const fetchLyrics = async () => {
      try {
        const params = new URLSearchParams({ title: trackName });
        if (artistName) {
          params.set("artist", artistName);
        }

        const res = await fetch(`/api/lyrics?${params}`, {
          signal: controller.signal,
        });

        // Aborted - don't update state
        if (controller.signal.aborted) return;

        // 404 = not found
        if (res.status === 404) {
          dispatch({ type: "FETCH_NOT_FOUND" });
          return;
        }

        // Other errors
        if (!res.ok) {
          dispatch({ type: "FETCH_ERROR", error: "Failed to fetch lyrics" });
          return;
        }

        // Parse response
        const data = await res.json();

        // Aborted while parsing
        if (controller.signal.aborted) return;

        // Check if instrumental
        if (data.instrumental) {
          dispatch({ type: "FETCH_INSTRUMENTAL" });
          return;
        }

        // Parse synced lyrics if available
        const lines = data.syncedLyrics
          ? parseSyncedLyrics(data.syncedLyrics)
          : [];

        dispatch({
          type: "FETCH_SUCCESS",
          lines,
          plainText: data.lyrics || null,
        });
      } catch (err) {
        // Ignore abort errors - expected when track changes
        if (err instanceof Error && err.name === "AbortError") return;

        console.error("Lyrics fetch error:", err);
        if (!controller.signal.aborted) {
          dispatch({ type: "FETCH_ERROR", error: "Connection failed" });
        }
      }
    };

    fetchLyrics();

    // Cleanup: abort on unmount or track change
    return () => {
      controller.abort();
    };
  }, [trackKey, trackName, artistName]);

  // -------------------------------------------------------------------------
  // Effect: Update current line index based on position
  // This is separate for performance - position changes at ~60fps
  // -------------------------------------------------------------------------
  useEffect(() => {
    // Only compute for synced lyrics
    if (state.status !== "synced" || state.lines.length === 0) return;

    const index = findLineIndex(state.lines, position);

    // Only dispatch if changed (reducer also checks, but this avoids dispatch overhead)
    if (index !== state.currentLineIndex) {
      dispatch({ type: "UPDATE_POSITION", index });
    }
  }, [position, state.status, state.lines, state.currentLineIndex]);

  return {
    status: state.status,
    lines: state.lines,
    currentLineIndex: state.currentLineIndex,
    plainText: state.plainText,
    error: state.error,
  };
}
