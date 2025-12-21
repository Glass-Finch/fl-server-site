/**
 * Tests for VolumeControl component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import VolumeControl from "./VolumeControl";

describe("VolumeControl", () => {
  const defaultProps = {
    volume: 0.5,
    onVolumeChange: vi.fn(),
  };

  it("renders volume button", () => {
    render(<VolumeControl {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Volume control" })).toBeInTheDocument();
  });

  it("shows popup when button clicked", () => {
    render(<VolumeControl {...defaultProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Volume control" }));

    expect(screen.getByRole("slider", { name: "Volume" })).toBeInTheDocument();
  });

  it("hides popup when button clicked again", () => {
    render(<VolumeControl {...defaultProps} />);

    const button = screen.getByRole("button", { name: "Volume control" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(screen.queryByRole("slider", { name: "Volume" })).toBeNull();
  });

  it("calls onVolumeChange when slider value changes", () => {
    const onVolumeChange = vi.fn();
    render(<VolumeControl {...defaultProps} onVolumeChange={onVolumeChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Volume control" }));
    const slider = screen.getByRole("slider", { name: "Volume" });
    fireEvent.change(slider, { target: { value: "0.75" } });

    expect(onVolumeChange).toHaveBeenCalledWith(0.75);
  });

  it("shows muted icon when volume is 0", () => {
    const { container } = render(<VolumeControl {...defaultProps} volume={0} />);

    // The muted icon has a specific path that includes the muted speaker
    const svg = container.querySelector("svg");
    expect(svg?.innerHTML).toContain("M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21");
  });

  it("shows low volume icon when volume is less than 0.5", () => {
    const { container } = render(<VolumeControl {...defaultProps} volume={0.3} />);

    const svg = container.querySelector("svg");
    expect(svg?.innerHTML).toContain("M18.5 12c0-1.77");
  });

  it("shows high volume icon when volume is 0.5 or more", () => {
    const { container } = render(<VolumeControl {...defaultProps} volume={0.8} />);

    const svg = container.querySelector("svg");
    expect(svg?.innerHTML).toContain("M3 9v6h4l5 5V4L7 9H3z");
  });

  it("slider has correct min, max, and step values", () => {
    render(<VolumeControl {...defaultProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Volume control" }));
    const slider = screen.getByRole("slider", { name: "Volume" });

    expect(slider).toHaveAttribute("min", "0");
    expect(slider).toHaveAttribute("max", "1");
    expect(slider).toHaveAttribute("step", "0.01");
  });

  it("slider reflects current volume value", () => {
    render(<VolumeControl {...defaultProps} volume={0.75} />);

    fireEvent.click(screen.getByRole("button", { name: "Volume control" }));
    const slider = screen.getByRole("slider", { name: "Volume" });

    expect(slider).toHaveValue("0.75");
  });
});
