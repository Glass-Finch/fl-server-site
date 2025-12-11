/**
 * Lyrics Types
 *
 * Type definitions for the lyrics system.
 * Used by useLyrics hook and Lyrics component.
 */

/**
 * A single line of synced lyrics with timestamp.
 */
export interface LyricLine {
  /** Time in milliseconds from song start */
  time: number;
  /** The lyric text */
  text: string;
}

/**
 * Status of the lyrics state machine.
 */
export type LyricsStatus =
  | "idle" // No track selected
  | "loading" // Fetching lyrics
  | "synced" // Has timed lyrics
  | "plain" // Has plain text only (no timestamps)
  | "instrumental" // Track is instrumental
  | "not_found" // No lyrics available
  | "error"; // Fetch failed
