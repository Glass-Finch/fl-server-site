/**
 * Tests for useDomainActions hook
 *
 * Unit tests for the domain action execution hook.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDomainActions } from "./useDomainActions";
import * as domainActions from "@/lib/domain-actions";

vi.mock("@/lib/domain-actions");

const mockExecuteDomainAction = vi.mocked(domainActions.executeDomainAction);

describe("useDomainActions", () => {
  const defaultOptions = {
    domain: "test.online",
    authToken: "test-token",
    onActionComplete: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("initial state", () => {
    it("returns correct initial values", () => {
      const { result } = renderHook(() => useDomainActions(defaultOptions));

      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.dnsDetails).toBeNull();
      expect(result.current.showDnsDetails).toBe(false);
    });

    it("returns stable function references", () => {
      const { result, rerender } = renderHook(() => useDomainActions(defaultOptions));

      const firstHandleAction = result.current.handleAction;
      const firstClearError = result.current.clearError;
      const firstSetShowDnsDetails = result.current.setShowDnsDetails;

      rerender();

      expect(result.current.handleAction).toBe(firstHandleAction);
      expect(result.current.clearError).toBe(firstClearError);
      expect(result.current.setShowDnsDetails).toBe(firstSetShowDnsDetails);
    });
  });

  describe("handleAction", () => {
    it("sets isLoading to true during action", async () => {
      let resolveAction: (value: { success: boolean }) => void;
      mockExecuteDomainAction.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveAction = resolve;
        })
      );

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      expect(result.current.isLoading).toBe(false);

      act(() => {
        void result.current.handleAction("disable");
      });

      expect(result.current.isLoading).toBe(true);

      await act(async () => {
        resolveAction!({ success: true });
      });

      expect(result.current.isLoading).toBe(false);
    });

    it("calls executeDomainAction with correct parameters", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(mockExecuteDomainAction).toHaveBeenCalledWith("disable", {
        domain: "test.online",
        authToken: "test-token",
        payload: undefined,
      });
    });

    it("passes payload to executeDomainAction", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("redirect", "https://example.com");
      });

      expect(mockExecuteDomainAction).toHaveBeenCalledWith("redirect", {
        domain: "test.online",
        authToken: "test-token",
        payload: "https://example.com",
      });
    });

    it("returns true on successful action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      let actionResult: boolean;
      await act(async () => {
        actionResult = await result.current.handleAction("disable");
      });

      expect(actionResult!).toBe(true);
    });

    it("returns false and sets error on failed action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({
        success: false,
        error: "Domain not found",
      });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      let actionResult: boolean;
      await act(async () => {
        actionResult = await result.current.handleAction("disable");
      });

      expect(actionResult!).toBe(false);
      expect(result.current.error).toBe("Domain not found");
    });

    it("uses default error message when none provided", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({ success: false });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(result.current.error).toBe("Action failed");
    });

    it("calls onActionComplete on successful non-DNS action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({ success: true });
      const onActionComplete = vi.fn();

      const { result } = renderHook(() =>
        useDomainActions({ ...defaultOptions, onActionComplete })
      );

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(onActionComplete).toHaveBeenCalledOnce();
    });

    it("does not call onActionComplete on failed action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({ success: false });
      const onActionComplete = vi.fn();

      const { result } = renderHook(() =>
        useDomainActions({ ...defaultOptions, onActionComplete })
      );

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(onActionComplete).not.toHaveBeenCalled();
    });

    it("clears previous error before new action", async () => {
      mockExecuteDomainAction
        .mockResolvedValueOnce({ success: false, error: "First error" })
        .mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(result.current.error).toBe("First error");

      await act(async () => {
        await result.current.handleAction("enable");
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("DNS action", () => {
    const mockDnsDetails = {
      records: [{ type: "A", host: "test.online", value: "76.76.21.21" }],
      verification: { txtHost: "_vercel.test.online", txtValue: "abc", verified: true },
      vercel: { added: true, verified: true },
      expectedARecord: "76.76.21.21",
    };

    it("sets dnsDetails and showDnsDetails on successful DNS action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({
        success: true,
        dnsDetails: mockDnsDetails,
      });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("dns");
      });

      expect(result.current.dnsDetails).toEqual(mockDnsDetails);
      expect(result.current.showDnsDetails).toBe(true);
    });

    it("does not call onActionComplete for DNS action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({
        success: true,
        dnsDetails: mockDnsDetails,
      });
      const onActionComplete = vi.fn();

      const { result } = renderHook(() =>
        useDomainActions({ ...defaultOptions, onActionComplete })
      );

      await act(async () => {
        await result.current.handleAction("dns");
      });

      expect(onActionComplete).not.toHaveBeenCalled();
    });

    it("returns true for successful DNS action", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({
        success: true,
        dnsDetails: mockDnsDetails,
      });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      let actionResult: boolean;
      await act(async () => {
        actionResult = await result.current.handleAction("dns");
      });

      expect(actionResult!).toBe(true);
    });
  });

  describe("error handling", () => {
    it("handles thrown Error with message", async () => {
      mockExecuteDomainAction.mockRejectedValueOnce(new Error("Network error"));

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      let actionResult: boolean;
      await act(async () => {
        actionResult = await result.current.handleAction("disable");
      });

      expect(actionResult!).toBe(false);
      expect(result.current.error).toBe("Network error");
    });

    it("handles thrown non-Error with fallback message", async () => {
      mockExecuteDomainAction.mockRejectedValueOnce("string error");

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(result.current.error).toBe("Unknown error");
    });

    it("sets isLoading to false after error", async () => {
      mockExecuteDomainAction.mockRejectedValueOnce(new Error("Network error"));

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(result.current.isLoading).toBe(false);
    });
  });

  describe("clearError", () => {
    it("clears the error state", async () => {
      mockExecuteDomainAction.mockResolvedValueOnce({
        success: false,
        error: "Test error",
      });

      const { result } = renderHook(() => useDomainActions(defaultOptions));

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(result.current.error).toBe("Test error");

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("setShowDnsDetails", () => {
    it("updates showDnsDetails state", () => {
      const { result } = renderHook(() => useDomainActions(defaultOptions));

      expect(result.current.showDnsDetails).toBe(false);

      act(() => {
        result.current.setShowDnsDetails(true);
      });

      expect(result.current.showDnsDetails).toBe(true);

      act(() => {
        result.current.setShowDnsDetails(false);
      });

      expect(result.current.showDnsDetails).toBe(false);
    });
  });

  describe("options changes", () => {
    it("uses updated domain in subsequent actions", async () => {
      mockExecuteDomainAction.mockResolvedValue({ success: true });

      const { result, rerender } = renderHook((props) => useDomainActions(props), {
        initialProps: defaultOptions,
      });

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(mockExecuteDomainAction).toHaveBeenLastCalledWith("disable", {
        domain: "test.online",
        authToken: "test-token",
        payload: undefined,
      });

      rerender({ ...defaultOptions, domain: "new.online" });

      await act(async () => {
        await result.current.handleAction("disable");
      });

      expect(mockExecuteDomainAction).toHaveBeenLastCalledWith("disable", {
        domain: "new.online",
        authToken: "test-token",
        payload: undefined,
      });
    });
  });
});
