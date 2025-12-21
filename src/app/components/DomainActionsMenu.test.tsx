/**
 * DomainActionsMenu Accessibility Tests
 *
 * Tests for ARIA attributes and keyboard navigation (Issue #117).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DomainActionsMenu from "./DomainActionsMenu";

describe("DomainActionsMenu - Accessibility (Issue #117)", () => {
  const defaultProps = {
    domain: "test.online",
    disabled: false,
    redirectUrl: null,
    authToken: "test-token",
    onActionComplete: vi.fn(),
  };

  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("trigger button", () => {
    it("has aria-haspopup=menu", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      const button = screen.getByRole("button", { name: /actions for test\.online/i });
      expect(button).toHaveAttribute("aria-haspopup", "menu");
    });

    it("has aria-expanded=false when closed", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      const button = screen.getByRole("button", { name: /actions for test\.online/i });
      expect(button).toHaveAttribute("aria-expanded", "false");
    });

    it("has aria-expanded=true when open", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      const button = screen.getByRole("button", { name: /actions for test\.online/i });
      fireEvent.click(button);

      expect(button).toHaveAttribute("aria-expanded", "true");
    });

    it("has aria-label with domain name", () => {
      render(<DomainActionsMenu {...defaultProps} domain="custom.online" />);

      const button = screen.getByRole("button", { name: /actions for custom\.online/i });
      expect(button).toHaveAttribute("aria-label", "Actions for custom.online");
    });
  });

  describe("dropdown menu", () => {
    it("has role=menu when open", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));

      const menu = screen.getByRole("menu");
      expect(menu).toBeInTheDocument();
      expect(menu).toHaveAttribute("aria-label", "Domain actions menu");
    });

    it("menu items have role=menuitem", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));

      const menuItems = screen.getAllByRole("menuitem");
      expect(menuItems).toHaveLength(5); // Disable, Redirect, DNS, Refresh, Remove
    });
  });

  describe("keyboard navigation", () => {
    it("closes menu on Escape key from trigger button", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      const button = screen.getByRole("button", { name: /actions for/i });
      fireEvent.click(button);

      // Menu should be open
      expect(screen.getByRole("menu")).toBeInTheDocument();

      // Press Escape on the button
      fireEvent.keyDown(button, { key: "Escape" });

      // Menu should be closed
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("closes menu on Escape key from menu", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));

      const menu = screen.getByRole("menu");
      fireEvent.keyDown(menu, { key: "Escape" });

      expect(screen.queryByRole("menu")).toBeNull();
    });
  });

  describe("error message", () => {
    it("has role=alert when error is shown", async () => {
      // Mock fetch to return an error
      global.fetch = vi.fn().mockResolvedValueOnce({
        json: () => Promise.resolve({ success: false, error: "Test error" }),
      });

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));

      // Click disable to trigger an error
      const disableButton = screen.getByRole("menuitem", { name: /disable/i });
      fireEvent.click(disableButton);

      // Wait for error to appear
      const errorAlert = await screen.findByRole("alert");
      expect(errorAlert).toHaveTextContent("Test error");
    });
  });
});
