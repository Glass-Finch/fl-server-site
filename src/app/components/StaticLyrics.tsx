"use client";

import { useEffect, useState } from "react";

interface StaticLyricsProps {
  trackName: string | null;
  artistName: string | null;
}

type LyricsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; lyrics: string }
  | { status: "instrumental" }
  | { status: "not_found" }
  | { status: "error"; message: string };

/**
 * Static lyrics display - plain text, no syncing
 */
export default function StaticLyrics({ trackName, artistName }: StaticLyricsProps) {
  const [state, setState] = useState<LyricsState>({ status: "idle" });

  useEffect(() => {
    if (!trackName) {
      setState({ status: "idle" });
      return;
    }

    const controller = new AbortController();
    setState({ status: "loading" });

    const fetchLyrics = async () => {
      try {
        const params = new URLSearchParams();
        params.set("title", trackName);
        if (artistName) params.set("artist", artistName);

        const res = await fetch(`/api/lyrics?${params}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const data = await res.json();

        if (data.instrumental) {
          setState({ status: "instrumental" });
          return;
        }

        if (!res.ok || !data.lyrics) {
          setState({ status: "not_found" });
          return;
        }

        setState({ status: "found", lyrics: data.lyrics });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setState({ status: "error", message: "Failed to load lyrics" });
      }
    };

    fetchLyrics();

    return () => controller.abort();
  }, [trackName, artistName]);

  // Idle - no track selected
  if (state.status === "idle") {
    return (
      <div className="h-full flex items-center justify-center">
        <span className="text-[var(--text-muted)] text-sm">
          Select a track to view lyrics
        </span>
      </div>
    );
  }

  // Loading
  if (state.status === "loading") {
    return (
      <div className="h-full flex items-center justify-center">
        <span className="text-[var(--text-muted)] text-sm">
          Loading lyrics...
        </span>
      </div>
    );
  }

  // Instrumental
  if (state.status === "instrumental") {
    return (
      <div className="h-full flex items-center justify-center">
        <span className="text-[var(--copper)] text-sm italic">
          Instrumental
        </span>
      </div>
    );
  }

  // Not found
  if (state.status === "not_found") {
    return (
      <div className="h-full flex items-center justify-center">
        <span className="text-[var(--text-muted)] text-sm">
          No lyrics available
        </span>
      </div>
    );
  }

  // Error
  if (state.status === "error") {
    return (
      <div className="h-full flex items-center justify-center">
        <span className="text-[var(--status-failed)] text-sm">
          {state.message}
        </span>
      </div>
    );
  }

  // Found - display lyrics
  return (
    <div className="h-full overflow-y-auto p-4">
      <pre className="text-xs text-[var(--text-primary)] whitespace-pre-wrap font-mono leading-relaxed">
        {state.lyrics}
      </pre>
    </div>
  );
}
