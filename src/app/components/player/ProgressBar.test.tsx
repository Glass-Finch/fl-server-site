/**
 * Tests for ProgressBar component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ProgressBar, { formatTime } from "./ProgressBar";

describe("ProgressBar", () => {
  const defaultProps = {
    position: 60000, // 1 minute
    duration: 180000, // 3 minutes
    onSeek: vi.fn(),
  };

  it("renders current position and duration", () => {
    render(<ProgressBar {...defaultProps} />);

    expect(screen.getByText("1:00")).toBeInTheDocument();
    expect(screen.getByText("3:00")).toBeInTheDocument();
  });

  it("renders seek slider with correct values", () => {
    render(<ProgressBar {...defaultProps} />);

    const slider = screen.getByRole("slider", { name: "Seek position" });
    expect(slider).toHaveAttribute("min", "0");
    expect(slider).toHaveAttribute("max", "180000");
    expect(slider).toHaveValue("60000");
  });

  it("calls onSeek when slider value changes", () => {
    const onSeek = vi.fn();
    render(<ProgressBar {...defaultProps} onSeek={onSeek} />);

    const slider = screen.getByRole("slider", { name: "Seek position" });
    fireEvent.change(slider, { target: { value: "90000" } });

    expect(onSeek).toHaveBeenCalledWith(90000);
  });

  it("handles zero duration", () => {
    render(<ProgressBar {...defaultProps} duration={0} />);

    const slider = screen.getByRole("slider", { name: "Seek position" });
    expect(slider).toHaveAttribute("max", "100");
  });
});

describe("formatTime", () => {
  it("formats milliseconds to mm:ss", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(1000)).toBe("0:01");
    expect(formatTime(60000)).toBe("1:00");
    expect(formatTime(61000)).toBe("1:01");
    expect(formatTime(125000)).toBe("2:05");
    expect(formatTime(3600000)).toBe("60:00");
  });

  it("pads seconds with leading zero", () => {
    expect(formatTime(5000)).toBe("0:05");
    expect(formatTime(65000)).toBe("1:05");
  });

  it("handles negative values by returning 0:00", () => {
    expect(formatTime(-1000)).toBe("0:00");
    expect(formatTime(-60000)).toBe("0:00");
  });

  it("handles NaN by returning 0:00", () => {
    expect(formatTime(NaN)).toBe("0:00");
  });

  it("handles Infinity by returning 0:00", () => {
    expect(formatTime(Infinity)).toBe("0:00");
    expect(formatTime(-Infinity)).toBe("0:00");
  });
});

describe("ProgressBar edge cases", () => {
  const defaultProps = {
    position: 60000,
    duration: 180000,
    onSeek: vi.fn(),
  };

  it("handles position greater than duration without crashing", () => {
    render(<ProgressBar {...defaultProps} position={200000} duration={180000} />);

    // Should render without crashing - browser clamps slider to max
    expect(screen.getByRole("slider")).toBeInTheDocument();
    // Position time display should show formatted time (3:20 for 200000ms)
    expect(screen.getByText("3:20")).toBeInTheDocument();
  });

  it("handles negative position by displaying 0:00", () => {
    render(<ProgressBar {...defaultProps} position={-1000} />);

    expect(screen.getByText("0:00")).toBeInTheDocument();
  });
});
