/**
 * Tests for RedirectInputSection component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RedirectInputSection from "./RedirectInputSection";

describe("RedirectInputSection", () => {
  const defaultProps = {
    initialValue: "",
    isLoading: false,
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
  };

  it("renders input with initial value", () => {
    render(<RedirectInputSection {...defaultProps} initialValue="https://example.com" />);

    const input = screen.getByRole("textbox");
    expect(input).toHaveValue("https://example.com");
  });

  it("renders placeholder text", () => {
    render(<RedirectInputSection {...defaultProps} />);

    expect(screen.getByPlaceholderText("https://example.com")).toBeInTheDocument();
  });

  it("shows Clear button when input is empty", () => {
    render(<RedirectInputSection {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("shows Set button when input has value", () => {
    render(<RedirectInputSection {...defaultProps} initialValue="https://example.com" />);

    expect(screen.getByRole("button", { name: "Set" })).toBeInTheDocument();
  });

  it("updates button text when input changes from empty to non-empty", () => {
    render(<RedirectInputSection {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();

    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "https://new-url.com" } });

    expect(screen.getByRole("button", { name: "Set" })).toBeInTheDocument();
  });

  it("calls onSubmit with URL when Set clicked", () => {
    const onSubmit = vi.fn();
    render(
      <RedirectInputSection
        {...defaultProps}
        onSubmit={onSubmit}
        initialValue="https://example.com"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Set" }));

    expect(onSubmit).toHaveBeenCalledWith("https://example.com");
  });

  it("calls onSubmit with null when Clear clicked", () => {
    const onSubmit = vi.fn();
    render(<RedirectInputSection {...defaultProps} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(onSubmit).toHaveBeenCalledWith(null);
  });

  it("calls onCancel when Cancel clicked", () => {
    const onCancel = vi.fn();
    render(<RedirectInputSection {...defaultProps} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("disables submit button when loading", () => {
    render(<RedirectInputSection {...defaultProps} isLoading={true} />);

    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("updates input value when typing", () => {
    render(<RedirectInputSection {...defaultProps} />);

    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "https://typed-url.com" } });

    expect(input).toHaveValue("https://typed-url.com");
  });
});
