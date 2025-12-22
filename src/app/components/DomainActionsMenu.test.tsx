/**
 * DomainActionsMenu Tests
 *
 * Tests for accessibility (Issue #117) and action execution (Issues #181, #182).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DomainActionsMenu from "./DomainActionsMenu";

const createMockResponse = (data: unknown, ok = true) => ({
  ok,
  json: () => Promise.resolve(data),
  text: () => Promise.resolve(JSON.stringify(data)),
});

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
      // Mock fetch to return an API-level error (HTTP 200, but success: false)
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ success: false, error: "Test error" }),
        text: () => Promise.resolve('{"success":false,"error":"Test error"}'),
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

describe("DomainActionsMenu - Action Execution (Issues #181, #182)", () => {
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

  describe("disable/enable actions", () => {
    it("calls disable API when clicking Disable", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({ success: true }));

      render(<DomainActionsMenu {...defaultProps} disabled={false} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /disable/i }));

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/domains/test.online/disable",
          expect.objectContaining({ method: "POST" })
        );
      });
    });

    it("calls disable endpoint with disabled=false when clicking Enable", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({ success: true }));

      render(<DomainActionsMenu {...defaultProps} disabled={true} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /enable/i }));

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/domains/test.online/disable",
          expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ disabled: false }),
          })
        );
      });
    });

    it("closes menu after successful disable action", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({ success: true }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      expect(screen.getByRole("menu")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("menuitem", { name: /disable/i }));

      await waitFor(() => {
        expect(screen.queryByRole("menu")).toBeNull();
      });
    });

    it("calls onActionComplete after successful action", async () => {
      const onActionComplete = vi.fn();
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({ success: true }));

      render(<DomainActionsMenu {...defaultProps} onActionComplete={onActionComplete} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /disable/i }));

      await waitFor(() => {
        expect(onActionComplete).toHaveBeenCalledOnce();
      });
    });
  });

  describe("DNS action", () => {
    const mockDnsDetails = {
      records: [
        { type: "A", host: "test.online", value: "76.76.21.21" },
        { type: "TXT", host: "_vercel.test.online", value: "vc-domain-verify=abc123" },
      ],
      verification: {
        txtHost: "_vercel.test.online",
        txtValue: "vc-domain-verify=abc123",
        verified: true,
      },
      vercel: {
        added: true,
        verified: true,
      },
      expectedARecord: "76.76.21.21",
    };

    it("shows DNS details panel after successful DNS fetch", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse({ success: true, dnsDetails: mockDnsDetails }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /view dns/i }));

      await waitFor(() => {
        // DNS details panel shows Vercel status, A Record, and TXT
        expect(screen.getByText("Vercel:")).toBeInTheDocument();
        expect(screen.getByText("A Record:")).toBeInTheDocument();
      });
    });

    it("keeps menu open after DNS view (to show details)", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse({ success: true, dnsDetails: mockDnsDetails }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /view dns/i }));

      await waitFor(() => {
        expect(screen.getByRole("menu")).toBeInTheDocument();
      });
    });
  });

  describe("remove confirmation", () => {
    it("shows confirmation dialog when clicking Remove", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /remove from system/i }));

      // Check the domain name is in the confirmation text
      expect(screen.getByText("test.online")).toBeInTheDocument();
      expect(screen.getByText(/from system\?/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^remove$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /cancel/i })).toBeInTheDocument();
    });

    it("calls remove API with DELETE method when confirming removal", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({ success: true }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /remove from system/i }));
      fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/domains/test.online/remove",
          expect.objectContaining({ method: "DELETE" })
        );
      });
    });

    it("cancels removal and returns to menu items", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /remove from system/i }));

      // Now in confirmation view
      expect(screen.getByText("test.online")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

      // Back to menu items
      expect(screen.getByRole("menuitem", { name: /disable/i })).toBeInTheDocument();
    });
  });

  describe("redirect action", () => {
    it("shows redirect input when clicking Set Redirect", () => {
      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /set redirect/i }));

      expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("shows 'Change Redirect' when redirect is already set", () => {
      render(<DomainActionsMenu {...defaultProps} redirectUrl="https://example.com" />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));

      expect(screen.getByRole("menuitem", { name: /change redirect/i })).toBeInTheDocument();
    });
  });

  describe("refresh action", () => {
    it("calls refresh API when clicking Refresh Status", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({ success: true }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /refresh status/i }));

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/domains/test.online/refresh",
          expect.objectContaining({ method: "POST" })
        );
      });
    });
  });

  describe("error handling", () => {
    it("displays error message when action fails", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse({ success: false, error: "Domain not found" }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /disable/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("Domain not found");
      });
    });

    it("displays error on HTTP failure", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(createMockResponse({}, false));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /disable/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeInTheDocument();
      });
    });

    it("keeps menu open when action fails", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse({ success: false, error: "Failed" }));

      render(<DomainActionsMenu {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /actions for/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /disable/i }));

      await waitFor(() => {
        expect(screen.getByRole("menu")).toBeInTheDocument();
      });
    });
  });
});
