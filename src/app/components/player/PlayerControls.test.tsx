/**
 * Tests for PlayerControls component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import PlayerControls from "./PlayerControls";

describe("PlayerControls", () => {
  const defaultProps = {
    isPlaying: false,
    shuffle: false,
    repeatMode: "off" as const,
    onSkipPrevious: vi.fn(),
    onTogglePlay: vi.fn(),
    onSkipNext: vi.fn(),
    onToggleShuffle: vi.fn(),
    onCycleRepeat: vi.fn(),
  };

  it("renders all control buttons", () => {
    render(<PlayerControls {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Previous track" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next track" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enable shuffle" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Repeat mode: off" })).toBeInTheDocument();
  });

  it("calls onSkipPrevious when previous button clicked", () => {
    const onSkipPrevious = vi.fn();
    render(<PlayerControls {...defaultProps} onSkipPrevious={onSkipPrevious} />);

    fireEvent.click(screen.getByRole("button", { name: "Previous track" }));
    expect(onSkipPrevious).toHaveBeenCalledOnce();
  });

  it("calls onTogglePlay when play button clicked", () => {
    const onTogglePlay = vi.fn();
    render(<PlayerControls {...defaultProps} onTogglePlay={onTogglePlay} />);

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onTogglePlay).toHaveBeenCalledOnce();
  });

  it("shows Pause label when isPlaying is true", () => {
    render(<PlayerControls {...defaultProps} isPlaying={true} />);

    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("calls onSkipNext when next button clicked", () => {
    const onSkipNext = vi.fn();
    render(<PlayerControls {...defaultProps} onSkipNext={onSkipNext} />);

    fireEvent.click(screen.getByRole("button", { name: "Next track" }));
    expect(onSkipNext).toHaveBeenCalledOnce();
  });

  it("calls onToggleShuffle when shuffle button clicked", () => {
    const onToggleShuffle = vi.fn();
    render(<PlayerControls {...defaultProps} onToggleShuffle={onToggleShuffle} />);

    fireEvent.click(screen.getByRole("button", { name: "Enable shuffle" }));
    expect(onToggleShuffle).toHaveBeenCalledOnce();
  });

  it("shows Disable shuffle label when shuffle is on", () => {
    render(<PlayerControls {...defaultProps} shuffle={true} />);

    expect(screen.getByRole("button", { name: "Disable shuffle" })).toBeInTheDocument();
  });

  it("calls onCycleRepeat when repeat button clicked", () => {
    const onCycleRepeat = vi.fn();
    render(<PlayerControls {...defaultProps} onCycleRepeat={onCycleRepeat} />);

    fireEvent.click(screen.getByRole("button", { name: "Repeat mode: off" }));
    expect(onCycleRepeat).toHaveBeenCalledOnce();
  });

  it("shows correct repeat mode labels", () => {
    const { rerender } = render(<PlayerControls {...defaultProps} repeatMode="context" />);
    expect(screen.getByRole("button", { name: "Repeat mode: context" })).toBeInTheDocument();

    rerender(<PlayerControls {...defaultProps} repeatMode="track" />);
    expect(screen.getByRole("button", { name: "Repeat mode: track" })).toBeInTheDocument();
  });

  it("shows 1 badge when repeat mode is track", () => {
    render(<PlayerControls {...defaultProps} repeatMode="track" />);

    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("does not show 1 badge when repeat mode is not track", () => {
    render(<PlayerControls {...defaultProps} repeatMode="context" />);

    expect(screen.queryByText("1")).toBeNull();
  });
});
