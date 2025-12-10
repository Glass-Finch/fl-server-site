"use client";

import { useEffect, useState } from "react";

interface LyricsData {
  song: {
    id: number;
    title: string;
    artist: string;
    artistImageUrl: string;
    url: string;
    albumName: string | null;
    albumArtUrl: string | null;
    releaseDate: string | null;
    songArtUrl: string;
    description: string | null;
  };
  lyrics: string | null;
  lyricsUrl: string;
}

interface LyricsPanelProps {
  trackName: string | null;
  artistName: string | null;
  maxHeight?: string;
}

export default function LyricsPanel({
  trackName,
  artistName,
  maxHeight = "300px",
}: LyricsPanelProps) {
  const [lyricsData, setLyricsData] = useState<LyricsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastQuery, setLastQuery] = useState<string>("");

  useEffect(() => {
    async function fetchLyrics() {
      if (!trackName) {
        setLyricsData(null);
        setError(null);
        return;
      }

      // Avoid re-fetching same song
      const query = `${trackName}|${artistName || ""}`;
      if (query === lastQuery) {
        return;
      }

      setIsLoading(true);
      setError(null);
      setLastQuery(query);

      try {
        const params = new URLSearchParams({ title: trackName });
        if (artistName) {
          params.set("artist", artistName);
        }

        const response = await fetch(`/api/lyrics?${params}`);

        // Handle non-JSON responses gracefully
        let data;
        try {
          data = await response.json();
        } catch {
          // Response wasn't JSON (e.g., 500 HTML error page)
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
  }, [trackName, artistName, lastQuery]);

  // If no track selected, show placeholder
  if (!trackName) {
    return (
      <div
        className="lyrics-container border border-[var(--copper-border)] rounded-sm overflow-hidden"
        style={{
          boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.3)",
        }}
      >
        <div className="px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            LYRICS:
          </span>
        </div>
        <div
          className="p-4 text-center text-[var(--text-muted)] italic text-sm"
          style={{ maxHeight }}
        >
          Select a track to view lyrics...
        </div>
      </div>
    );
  }

  return (
    <div
      className="lyrics-container border border-[var(--copper-border)] rounded-sm overflow-hidden"
      style={{
        boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.3)",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] flex-shrink-0">
            LYRICS:
          </span>
          {lyricsData?.song && (
            <span className="text-[10px] text-[var(--copper)] truncate">
              {lyricsData.song.title}
            </span>
          )}
        </div>
        {lyricsData?.lyricsUrl && (
          <a
            href={lyricsData.lyricsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors flex-shrink-0 ml-2"
          >
            Genius
          </a>
        )}
      </div>

      {/* Content */}
      <div
        className="overflow-y-auto p-4"
        style={{ maxHeight }}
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
            <p className="text-[10px] text-[var(--copper-dark)] mt-2">
              {trackName} {artistName && `by ${artistName}`}
            </p>
          </div>
        ) : lyricsData?.lyrics ? (
          <div className="lyrics-text">
            {/* Song metadata */}
            <div className="flex items-start gap-3 mb-4 pb-3 border-b border-[var(--copper-border)]">
              {lyricsData.song.songArtUrl && (
                <img
                  src={lyricsData.song.songArtUrl}
                  alt={lyricsData.song.title}
                  className="w-12 h-12 rounded object-cover flex-shrink-0"
                  style={{
                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.4)",
                  }}
                />
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {lyricsData.song.title}
                </h3>
                <p className="text-[11px] text-[var(--copper)] truncate">
                  {lyricsData.song.artist}
                </p>
                {lyricsData.song.albumName && (
                  <p className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                    {lyricsData.song.albumName}
                  </p>
                )}
              </div>
            </div>

            {/* Lyrics */}
            <pre className="whitespace-pre-wrap font-mono text-[11px] text-[var(--text-primary)] leading-relaxed">
              {lyricsData.lyrics}
            </pre>
          </div>
        ) : (
          <div className="text-center py-8">
            <p className="text-[var(--text-muted)] text-sm italic">
              No lyrics available
            </p>
            {lyricsData?.lyricsUrl && (
              <a
                href={lyricsData.lyricsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] text-[var(--copper)] hover:underline mt-2 inline-block"
              >
                View on Genius
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
