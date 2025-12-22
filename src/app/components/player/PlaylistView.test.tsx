/**
 * Tests for PlaylistView component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import PlaylistView from "./PlaylistView";

describe("PlaylistView", () => {
  const mockPlaylist = [
    { name: "Track 1", artists: "Artist 1", trackId: "track1", addedAt: "2024-01-01T12:00:00Z" },
    { name: "Track 2", artists: "Artist 2", trackId: "track2" },
    { name: "Track 3", artists: "Artist 3", trackId: "track3" },
  ];

  const defaultProps = {
    playlist: mockPlaylist,
    currentTrackId: null,
    isPlaying: false,
    playlistName: "Test Playlist",
    onTrackClick: vi.fn(),
    onTogglePlay: vi.fn(),
  };

  it("renders nothing when playlist is empty", () => {
    const { container } = render(<PlaylistView {...defaultProps} playlist={[]} />);

    expect(container.firstChild).toBeNull();
  });

  it("renders playlist header with name", () => {
    render(<PlaylistView {...defaultProps} />);

    expect(screen.getByText("PLAYLIST")).toBeInTheDocument();
    expect(screen.getByText("Test Playlist")).toBeInTheDocument();
  });

  it("renders all tracks in playlist", () => {
    render(<PlaylistView {...defaultProps} />);

    expect(screen.getByText("Track 1")).toBeInTheDocument();
    expect(screen.getByText("Track 2")).toBeInTheDocument();
    expect(screen.getByText("Track 3")).toBeInTheDocument();
  });

  it("shows track numbers for non-current tracks", () => {
    render(<PlaylistView {...defaultProps} />);

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("shows play icon for current track when paused", () => {
    render(<PlaylistView {...defaultProps} currentTrackId="track1" isPlaying={false} />);

    expect(screen.getByText("▶")).toBeInTheDocument();
    expect(screen.queryByText("1")).toBeNull();
  });

  it("shows pause icon for current track when playing", () => {
    render(<PlaylistView {...defaultProps} currentTrackId="track1" isPlaying={true} />);

    expect(screen.getByText("⏸")).toBeInTheDocument();
  });

  it("calls onTrackClick when clicking a different track", () => {
    const onTrackClick = vi.fn();
    render(<PlaylistView {...defaultProps} onTrackClick={onTrackClick} currentTrackId="track1" />);

    fireEvent.click(screen.getByText("Track 2"));

    expect(onTrackClick).toHaveBeenCalledWith("track2");
  });

  it("calls onTogglePlay when clicking current track", () => {
    const onTogglePlay = vi.fn();
    render(<PlaylistView {...defaultProps} onTogglePlay={onTogglePlay} currentTrackId="track1" />);

    fireEvent.click(screen.getByText("Track 1"));

    expect(onTogglePlay).toHaveBeenCalledOnce();
  });

  it("shows artist names for each track", () => {
    render(<PlaylistView {...defaultProps} />);

    expect(screen.getByText("Artist 1")).toBeInTheDocument();
    expect(screen.getByText("Artist 2")).toBeInTheDocument();
    expect(screen.getByText("Artist 3")).toBeInTheDocument();
  });

  it("highlights current track with copper color", () => {
    render(<PlaylistView {...defaultProps} currentTrackId="track2" />);

    const track2Name = screen.getByText("Track 2");
    expect(track2Name).toHaveClass("text-[var(--copper)]");
  });

  it("does not render playlist name if not provided", () => {
    render(<PlaylistView {...defaultProps} playlistName={null} />);

    expect(screen.getByText("PLAYLIST")).toBeInTheDocument();
    expect(screen.queryByText("Test Playlist")).toBeNull();
  });

  it("disables track button when trackId is missing", () => {
    const playlistWithNoId = [{ name: "No ID Track", artists: "Artist" }];
    render(<PlaylistView {...defaultProps} playlist={playlistWithNoId} />);

    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
  });
});
