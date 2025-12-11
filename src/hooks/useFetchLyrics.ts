/**
 * useFetchLyrics Hook
 *
 * Shared hook for fetching lyrics from LRCLIB API.
 * Handles loading state, errors, and query deduplication.
 *
 * Issue #33: Extract shared lyrics fetching logic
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
    async function fetchLyrics() {
      if (!trackName) {
        setLyricsData(null);
        setError(null);
        return;
      }

      // Query deduplication - avoid re-fetching same song
      const query = `${trackName}|${artistName || ""}`;
      if (query === lastQueryRef.current) {
        return;
      }

      // Clear old data immediately to prevent stale lyrics flash (Issue #50)
      setLyricsData(null);
      setIsLoading(true);
      setError(null);
      lastQueryRef.current = query;

      try {
        const params = new URLSearchParams({ title: trackName });
        if (artistName) {
          params.set("artist", artistName);
        }

        const response = await fetch(`/api/lyrics?${params}`);

        // Handle non-JSON responses gracefully (e.g., 500 HTML error page)
        let data;
        try {
          data = await response.json();
        } catch {
          setError("Server error - please try again");
          setLyricsData(null);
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
        console.error("Error fetching lyrics:", err);
        setError("Failed to connect to lyrics service");
        setLyricsData(null);
      } finally {
        setIsLoading(false);
      }
    }

    fetchLyrics();
  }, [trackName, artistName]);

  return { lyricsData, isLoading, error };
}
