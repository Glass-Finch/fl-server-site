/**
 * Tests for RemoveConfirmation component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RemoveConfirmation from "./RemoveConfirmation";

describe("RemoveConfirmation", () => {
  const defaultProps = {
    domain: "example.online",
    isLoading: false,
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  };

  it("renders domain name in confirmation message", () => {
    render(<RemoveConfirmation {...defaultProps} />);

    expect(screen.getByText("example.online")).toBeInTheDocument();
  });

  it("renders warning about NameSilo", () => {
    render(<RemoveConfirmation {...defaultProps} />);

    expect(screen.getByText("(Domain stays in NameSilo)")).toBeInTheDocument();
  });

  it("renders Remove and Cancel buttons", () => {
    render(<RemoveConfirmation {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("calls onConfirm when Remove clicked", () => {
    const onConfirm = vi.fn();
    render(<RemoveConfirmation {...defaultProps} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("calls onCancel when Cancel clicked", () => {
    const onCancel = vi.fn();
    render(<RemoveConfirmation {...defaultProps} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("disables Remove button when loading", () => {
    render(<RemoveConfirmation {...defaultProps} isLoading={true} />);

    expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
  });

  it("does not disable Cancel button when loading", () => {
    render(<RemoveConfirmation {...defaultProps} isLoading={true} />);

    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("has danger styling on Remove button", () => {
    render(<RemoveConfirmation {...defaultProps} />);

    const removeButton = screen.getByRole("button", { name: "Remove" });
    expect(removeButton).toHaveClass("text-[var(--status-failed)]");
  });
});
