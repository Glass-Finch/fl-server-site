/**
 * useFetchLyrics Hook
 *
 * Fetches lyrics from LRCLIB API with proper state management.
 * Uses discriminated union for clear state transitions.
 *
 * Fixes "kept loading" bug from original implementation by:
 * - Using AbortController for request cancellation
 * - No ref-based query deduplication (React handles re-renders)
 * - Clear state transitions
 */

"use client";

import { useEffect, useState } from "react";

export interface LyricsData {
  trackName: string;
  artistName: string;
  albumName: string | null;
  lyrics: string | null;
  syncedLyrics: string | null;
  instrumental: boolean;
}

type LyricsFetchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: LyricsData }
  | { status: "not_found" }
  | { status: "error"; message: string };

export interface UseFetchLyricsReturn {
  lyricsData: LyricsData | null;
  isLoading: boolean;
  error: string | null;
}

/**
 * Hook to fetch lyrics from LRCLIB API.
 *
 * @param trackName - Track title to search for
 * @param artistName - Optional artist name for better matching
 */
export function useFetchLyrics(
  trackName: string | null,
  artistName: string | null
): UseFetchLyricsReturn {
  const [state, setState] = useState<LyricsFetchState>({ status: "idle" });

  useEffect(() => {
    // No track = idle state
    if (!trackName) {
      setState({ status: "idle" });
      return;
    }

    // Create abort controller for this request
    const controller = new AbortController();

    async function fetchLyrics() {
      // TypeScript guard - trackName is guaranteed non-null here due to early return above
      if (!trackName) return;

      setState({ status: "loading" });

      try {
        const params = new URLSearchParams({ title: trackName });
        if (artistName) {
          params.set("artist", artistName);
        }

        const response = await fetch(`/api/lyrics?${params}`, {
          signal: controller.signal,
        });

        // Request was aborted
        if (controller.signal.aborted) return;

        // Handle non-JSON responses gracefully
        let data;
        try {
          data = await response.json();
        } catch {
          setState({ status: "error", message: "Server error - invalid response" });
          return;
        }

        // 404 = not found
        if (response.status === 404) {
          setState({ status: "not_found" });
          return;
        }

        // Other errors
        if (!response.ok) {
          setState({ status: "error", message: data?.error || "Failed to fetch lyrics" });
          return;
        }

        // Success
        setState({
          status: "success",
          data: {
            trackName: data.trackName,
            artistName: data.artistName,
            albumName: data.albumName || null,
            lyrics: data.lyrics || null,
            syncedLyrics: data.syncedLyrics || null,
            instrumental: data.instrumental || false,
          },
        });
      } catch (err) {
        // Ignore abort errors
        if (err instanceof Error && err.name === "AbortError") return;

        console.error("Error fetching lyrics:", err);
        setState({ status: "error", message: "Failed to connect to lyrics service" });
      }
    }

    void fetchLyrics();

    // Cleanup: abort request on unmount or when deps change
    return () => controller.abort();
  }, [trackName, artistName]);

  // Map state to return format for backwards compatibility
  return {
    lyricsData: state.status === "success" ? state.data : null,
    isLoading: state.status === "loading",
    error:
      state.status === "error"
        ? state.message
        : state.status === "not_found"
          ? "No lyrics found"
          : null,
  };
}
