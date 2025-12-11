/**
 * useFetchLyrics Hook
 *
 * Shared hook for fetching lyrics from LRCLIB API.
 * Handles loading state, errors, and request cancellation.
 *
 * Issue #33: Extract shared lyrics fetching logic
 * Issue #50: Fix stale fetch race condition with AbortController
 */

"use client";

import { useEffect, useState, useRef } from "react";

export interface LyricsData {
  trackName: string;
  artistName: string;
  albumName: string | null;
  lyrics: string | null;
  syncedLyrics: string | null;
  instrumental: boolean;
}

export interface UseFetchLyricsReturn {
  lyricsData: LyricsData | null;
  isLoading: boolean;
  error: string | null;
}

/**
 * Hook to fetch lyrics from LRCLIB API.
 *
 * Features:
 * - Cancels in-flight requests when track changes (prevents stale data)
 * - Query deduplication (won't re-fetch same track)
 * - Loading and error states
 * - Graceful handling of non-JSON responses
 *
 * @param trackName - Track title to search for
 * @param artistName - Optional artist name for better matching
 */
export function useFetchLyrics(
  trackName: string | null,
  artistName: string | null
): UseFetchLyricsReturn {
  const [lyricsData, setLyricsData] = useState<LyricsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastQueryRef = useRef<string>("");

  useEffect(() => {
    // No track selected - clear state
    if (!trackName) {
      setLyricsData(null);
      setError(null);
      setIsLoading(false);
      lastQueryRef.current = "";
      return;
    }

    // Query deduplication - avoid re-fetching same song
    const query = `${trackName}|${artistName || ""}`;
    if (query === lastQueryRef.current) {
      return;
    }

    // Create abort controller for this request (Issue #50)
    const abortController = new AbortController();

    async function fetchLyrics() {
      // Clear old data immediately to prevent stale lyrics flash (Issue #50)
      setLyricsData(null);
      setIsLoading(true);
      setError(null);
      lastQueryRef.current = query;

      try {
        // trackName is guaranteed non-null here (checked at top of effect)
        const params = new URLSearchParams({ title: trackName as string });
        if (artistName) {
          params.set("artist", artistName);
        }

        const response = await fetch(`/api/lyrics?${params}`, {
          signal: abortController.signal,
        });

        // Request was aborted - don't update state
        if (abortController.signal.aborted) {
          return;
        }

        // Handle non-JSON responses gracefully (e.g., 500 HTML error page)
        let data;
        try {
          data = await response.json();
        } catch {
          if (!abortController.signal.aborted) {
            setError("Server error - please try again");
            setLyricsData(null);
            setIsLoading(false);
          }
          return;
        }

        // Final check before setting state
        if (abortController.signal.aborted) {
          return;
        }

        if (!response.ok) {
          setError(data?.error || "Failed to fetch lyrics");
          setLyricsData(null);
        } else {
          setLyricsData(data);
          setError(null);
        }
      } catch (err) {
        // Ignore abort errors - they're expected when switching tracks
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        console.error("Error fetching lyrics:", err);
        if (!abortController.signal.aborted) {
          setError("Failed to connect to lyrics service");
          setLyricsData(null);
        }
      } finally {
        if (!abortController.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    fetchLyrics();

    // Cleanup: abort request if track changes before fetch completes
    return () => {
      abortController.abort();
    };
  }, [trackName, artistName]);

  return { lyricsData, isLoading, error };
}
