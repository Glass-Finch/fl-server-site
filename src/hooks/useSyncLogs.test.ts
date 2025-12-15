/**
 * useSyncLogs Hook Tests
 *
 * Tests for the sync logs subscription hook
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useSyncLogs } from "./useSyncLogs";

// Mock supabase-client
vi.mock("@/lib/supabase-client", () => ({
  getRecentLogsClient: vi.fn(),
  subscribeToLogs: vi.fn(),
}));

describe("useSyncLogs", () => {
  let mockSupabaseClient: {
    getRecentLogsClient: Mock;
    subscribeToLogs: Mock;
  };
  let unsubscribeMock: Mock;

  beforeEach(async () => {
    vi.clearAllMocks();
    unsubscribeMock = vi.fn();
    mockSupabaseClient = await import(
      "@/lib/supabase-client"
    ) as unknown as typeof mockSupabaseClient;

    // Default happy path setup
    mockSupabaseClient.getRecentLogsClient.mockResolvedValue([
      {
        id: "1",
        timestamp: "2025-12-15T10:30:00.000Z",
        level: "info",
        message: "Test log 1",
      },
      {
        id: "2",
        timestamp: "2025-12-15T10:31:00.000Z",
        level: "success",
        message: "Test log 2",
      },
    ]);
    mockSupabaseClient.subscribeToLogs.mockReturnValue(unsubscribeMock);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("initialization", () => {
    it("starts with isLoading true", () => {
      const { result } = renderHook(() => useSyncLogs());

      expect(result.current.isLoading).toBe(true);
    });

    it("fetches initial logs and sets isLoading to false", async () => {
      const { result } = renderHook(() => useSyncLogs(100, 50));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(mockSupabaseClient.getRecentLogsClient).toHaveBeenCalledWith(50);
      expect(result.current.logs).toHaveLength(2);
    });

    it("formats timestamps correctly (HH:MM:SS)", async () => {
      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Timestamps should be in HH:MM:SS format
      expect(result.current.logs[0].timestamp).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    });

    it("sets isConnected to true after successful init", async () => {
      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isConnected).toBe(true);
      });
    });

    it("subscribes to realtime logs after fetching initial", async () => {
      renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(mockSupabaseClient.subscribeToLogs).toHaveBeenCalled();
      });
    });
  });

  describe("error handling", () => {
    it("sets isConnected to false on fetch error", async () => {
      mockSupabaseClient.getRecentLogsClient.mockRejectedValue(
        new Error("Network error")
      );

      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.isConnected).toBe(false);
      expect(result.current.logs).toHaveLength(0);
    });

    it("exposes error state when fetch fails", async () => {
      mockSupabaseClient.getRecentLogsClient.mockRejectedValue(
        new Error("Connection failed")
      );

      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.error?.message).toBe("Connection failed");
    });

    it("sets isLoading to false even on error", async () => {
      mockSupabaseClient.getRecentLogsClient.mockRejectedValue(
        new Error("Database error")
      );

      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe("addLocalLog", () => {
    it("adds a local log entry with correct format", async () => {
      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const initialLength = result.current.logs.length;

      act(() => {
        result.current.addLocalLog("info", "Test local message");
      });

      expect(result.current.logs).toHaveLength(initialLength + 1);
      const lastLog = result.current.logs[result.current.logs.length - 1];
      expect(lastLog.level).toBe("info");
      expect(lastLog.message).toBe("Test local message");
      expect(lastLog.isCommand).toBe(false);
    });

    it("supports isCommand flag for CLI-style display", async () => {
      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.addLocalLog("info", "> /check domain", true);
      });

      const lastLog = result.current.logs[result.current.logs.length - 1];
      expect(lastLog.isCommand).toBe(true);
    });

    it("adds timestamp in HH:MM:SS format", async () => {
      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.addLocalLog("success", "Test message");
      });

      const lastLog = result.current.logs[result.current.logs.length - 1];
      expect(lastLog.timestamp).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    });
  });

  describe("maxLogs limit", () => {
    it("respects maxLogs limit when adding new entries", async () => {
      const maxLogs = 3;
      mockSupabaseClient.getRecentLogsClient.mockResolvedValue([
        { id: "1", timestamp: "2025-12-15T10:00:00Z", level: "info", message: "Log 1" },
        { id: "2", timestamp: "2025-12-15T10:01:00Z", level: "info", message: "Log 2" },
      ]);

      const { result } = renderHook(() => useSyncLogs(maxLogs, 50));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Add more logs than maxLogs
      act(() => {
        result.current.addLocalLog("info", "Log 3");
      });

      act(() => {
        result.current.addLocalLog("info", "Log 4");
      });

      expect(result.current.logs.length).toBeLessThanOrEqual(maxLogs);
    });

    it("keeps most recent logs when exceeding limit", async () => {
      const maxLogs = 2;
      mockSupabaseClient.getRecentLogsClient.mockResolvedValue([
        { id: "1", timestamp: "2025-12-15T10:00:00Z", level: "info", message: "Log 1" },
      ]);

      const { result } = renderHook(() => useSyncLogs(maxLogs, 50));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.addLocalLog("info", "Log 2");
      });

      act(() => {
        result.current.addLocalLog("info", "Log 3");
      });

      // Should have Log 2 and Log 3, not Log 1
      const messages = result.current.logs.map((l) => l.message);
      expect(messages).not.toContain("Log 1");
      expect(messages).toContain("Log 3");
    });
  });

  describe("clearLogs", () => {
    it("clears all logs", async () => {
      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.logs.length).toBeGreaterThan(0);

      act(() => {
        result.current.clearLogs();
      });

      expect(result.current.logs).toHaveLength(0);
    });
  });

  describe("cleanup", () => {
    it("unsubscribes on unmount", async () => {
      const { unmount } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(mockSupabaseClient.subscribeToLogs).toHaveBeenCalled();
      });

      unmount();

      expect(unsubscribeMock).toHaveBeenCalled();
    });
  });

  describe("realtime updates", () => {
    it("adds new logs from subscription callback", async () => {
      let subscribeCallback: (log: unknown) => void = () => {};
      mockSupabaseClient.subscribeToLogs.mockImplementation((cb) => {
        subscribeCallback = cb;
        return unsubscribeMock;
      });

      const { result } = renderHook(() => useSyncLogs());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const initialLength = result.current.logs.length;

      // Simulate realtime update
      act(() => {
        subscribeCallback({
          id: "new-1",
          timestamp: "2025-12-15T12:00:00.000Z",
          level: "success",
          message: "New realtime log",
        });
      });

      expect(result.current.logs).toHaveLength(initialLength + 1);
      expect(result.current.logs[result.current.logs.length - 1].message).toBe(
        "New realtime log"
      );
    });
  });
});
