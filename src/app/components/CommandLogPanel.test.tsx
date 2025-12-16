/**
 * CommandLogPanel Timeout Tests
 *
 * Tests for the confirmation timeout feature (Issue #114)
 * Verifies that pending purchase/removal confirmations auto-cancel after 60 seconds.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import CommandLogPanel from "./CommandLogPanel";
import { CONFIRMATION_TIMEOUT_MS } from "@/lib/constants";

// Mock the hooks
vi.mock("@/hooks/useSyncLogs", () => ({
  useSyncLogs: vi.fn(() => ({
    logs: [],
    isConnected: true,
    isLoading: false,
    addLocalLog: vi.fn(),
  })),
}));

vi.mock("@/hooks/useCommandParser", () => ({
  useCommandParser: vi.fn(() => ({
    parseCommand: vi.fn((input: string) => ({ command: "check", args: [input] })),
    executeCommand: vi.fn().mockResolvedValue({}),
    executePurchase: vi.fn().mockResolvedValue({ success: true }),
    executeRemoval: vi.fn().mockResolvedValue({ success: true }),
    isExecuting: false,
  })),
}));

vi.mock("@/lib/domain-validation", () => ({
  getAutocompleteSuggestion: vi.fn(() => null),
}));

describe("CommandLogPanel - Confirmation Timeout (Issue #114)", () => {
  let mockAddLocalLog: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    // Get mock for addLocalLog to verify timeout messages
    const useSyncLogs = await import("@/hooks/useSyncLogs");
    mockAddLocalLog = vi.fn();
    (useSyncLogs.useSyncLogs as ReturnType<typeof vi.fn>).mockReturnValue({
      logs: [],
      isConnected: true,
      isLoading: false,
      addLocalLog: mockAddLocalLog,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("verifies CONFIRMATION_TIMEOUT_MS is 60 seconds", () => {
    expect(CONFIRMATION_TIMEOUT_MS).toBe(60000);
  });

  it("renders command input and action buttons", () => {
    render(<CommandLogPanel authToken="test-token" />);

    expect(screen.getByPlaceholderText(/domain\.online or \/help/i)).toBeTruthy();
    expect(screen.getByTitle("Check domain availability")).toBeTruthy();
    expect(screen.getByTitle("Show available commands")).toBeTruthy();
  });

  describe("Purchase confirmation timeout", () => {
    it("shows pending purchase in placeholder text", async () => {
      const useCommandParser = await import("@/hooks/useCommandParser");
      (useCommandParser.useCommandParser as ReturnType<typeof vi.fn>).mockReturnValue({
        parseCommand: vi.fn(),
        executeCommand: vi.fn().mockResolvedValue({
          followUp: { type: "purchase", domain: "test.online", price: 2.99 },
        }),
        executePurchase: vi.fn(),
        executeRemoval: vi.fn(),
        isExecuting: false,
      });

      render(<CommandLogPanel authToken="test-token" />);
      const input = screen.getByPlaceholderText(/domain\.online or \/help/i);

      // Type a command and press Enter to trigger purchase confirmation
      await act(async () => {
        fireEvent.change(input, { target: { value: "/check test" } });
        fireEvent.keyDown(input, { key: "Enter" });
      });

      // Should show purchase confirmation in placeholder
      expect(screen.getByPlaceholderText(/Purchase test\.online\? \(y\/n\)/i)).toBeTruthy();
    });

    it("auto-cancels purchase after 60 seconds", async () => {
      const useCommandParser = await import("@/hooks/useCommandParser");
      (useCommandParser.useCommandParser as ReturnType<typeof vi.fn>).mockReturnValue({
        parseCommand: vi.fn(),
        executeCommand: vi.fn().mockResolvedValue({
          followUp: { type: "purchase", domain: "test.online", price: 2.99 },
        }),
        executePurchase: vi.fn(),
        executeRemoval: vi.fn(),
        isExecuting: false,
      });

      render(<CommandLogPanel authToken="test-token" />);
      const input = screen.getByPlaceholderText(/domain\.online or \/help/i);

      // Trigger purchase confirmation
      await act(async () => {
        fireEvent.change(input, { target: { value: "/check test" } });
        fireEvent.keyDown(input, { key: "Enter" });
      });

      // Verify purchase is pending
      expect(screen.getByPlaceholderText(/Purchase test\.online/i)).toBeTruthy();

      // Advance time by 60 seconds
      await act(async () => {
        vi.advanceTimersByTime(CONFIRMATION_TIMEOUT_MS);
      });

      // Should have called addLocalLog with timeout message
      expect(mockAddLocalLog).toHaveBeenCalledWith(
        "info",
        "Purchase cancelled (timeout after 60s)"
      );

      // Should return to default placeholder
      expect(screen.getByPlaceholderText(/domain\.online or \/help/i)).toBeTruthy();
    });
  });

  describe("Removal confirmation timeout", () => {
    it("auto-cancels removal after 60 seconds", async () => {
      const useCommandParser = await import("@/hooks/useCommandParser");
      (useCommandParser.useCommandParser as ReturnType<typeof vi.fn>).mockReturnValue({
        parseCommand: vi.fn(),
        executeCommand: vi.fn().mockResolvedValue({
          followUp: { type: "removal", domain: "remove.online" },
        }),
        executePurchase: vi.fn(),
        executeRemoval: vi.fn(),
        isExecuting: false,
      });

      render(<CommandLogPanel authToken="test-token" />);
      const input = screen.getByPlaceholderText(/domain\.online or \/help/i);

      // Trigger removal confirmation
      await act(async () => {
        fireEvent.change(input, { target: { value: "/remove remove.online" } });
        fireEvent.keyDown(input, { key: "Enter" });
      });

      // Verify removal is pending
      expect(screen.getByPlaceholderText(/Remove remove\.online/i)).toBeTruthy();

      // Advance time by 60 seconds
      await act(async () => {
        vi.advanceTimersByTime(CONFIRMATION_TIMEOUT_MS);
      });

      // Should have called addLocalLog with timeout message
      expect(mockAddLocalLog).toHaveBeenCalledWith(
        "info",
        "Removal cancelled (timeout after 60s)"
      );
    });
  });

  describe("Timeout cleanup", () => {
    it("clears timeout when user confirms with 'y'", async () => {
      const mockExecutePurchase = vi.fn().mockResolvedValue({ success: true });
      const useCommandParser = await import("@/hooks/useCommandParser");
      (useCommandParser.useCommandParser as ReturnType<typeof vi.fn>).mockReturnValue({
        parseCommand: vi.fn(),
        executeCommand: vi.fn().mockResolvedValue({
          followUp: { type: "purchase", domain: "test.online", price: 2.99 },
        }),
        executePurchase: mockExecutePurchase,
        executeRemoval: vi.fn(),
        isExecuting: false,
      });

      render(<CommandLogPanel authToken="test-token" />);
      const input = screen.getByPlaceholderText(/domain\.online or \/help/i);

      // Trigger purchase confirmation
      await act(async () => {
        fireEvent.change(input, { target: { value: "/check test" } });
        fireEvent.keyDown(input, { key: "Enter" });
      });

      // Confirm purchase before timeout
      await act(async () => {
        fireEvent.change(input, { target: { value: "y" } });
        fireEvent.keyDown(input, { key: "Enter" });
      });

      // executePurchase should be called
      expect(mockExecutePurchase).toHaveBeenCalledWith("test.online");

      // Advance time past timeout - should NOT log timeout message
      await act(async () => {
        vi.advanceTimersByTime(CONFIRMATION_TIMEOUT_MS);
      });

      // Should NOT have timeout cancellation message
      const timeoutCalls = mockAddLocalLog.mock.calls.filter(
        (call: unknown[]) => call[1] === "Purchase cancelled (timeout after 60s)"
      );
      expect(timeoutCalls).toHaveLength(0);
    });

    it("clears timeout when Escape is pressed", async () => {
      const useCommandParser = await import("@/hooks/useCommandParser");
      (useCommandParser.useCommandParser as ReturnType<typeof vi.fn>).mockReturnValue({
        parseCommand: vi.fn(),
        executeCommand: vi.fn().mockResolvedValue({
          followUp: { type: "purchase", domain: "test.online", price: 2.99 },
        }),
        executePurchase: vi.fn(),
        executeRemoval: vi.fn(),
        isExecuting: false,
      });

      render(<CommandLogPanel authToken="test-token" />);
      const input = screen.getByPlaceholderText(/domain\.online or \/help/i);

      // Trigger purchase confirmation
      await act(async () => {
        fireEvent.change(input, { target: { value: "/check test" } });
        fireEvent.keyDown(input, { key: "Enter" });
      });

      // Press Escape to cancel
      await act(async () => {
        fireEvent.keyDown(input, { key: "Escape" });
      });

      // Should have logged cancellation (not timeout)
      expect(mockAddLocalLog).toHaveBeenCalledWith("info", "Purchase cancelled");

      // Advance time past timeout - should NOT log timeout message
      await act(async () => {
        vi.advanceTimersByTime(CONFIRMATION_TIMEOUT_MS);
      });

      // Should NOT have timeout cancellation message
      const timeoutCalls = mockAddLocalLog.mock.calls.filter(
        (call: unknown[]) => call[1] === "Purchase cancelled (timeout after 60s)"
      );
      expect(timeoutCalls).toHaveLength(0);
    });
  });
});
