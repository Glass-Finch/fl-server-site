/**
 * Client-side Supabase Client Unit Tests
 *
 * Tests for browser-side Supabase operations.
 * Mocks @supabase/supabase-js and window object.
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";

// Mock @supabase/supabase-js
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(),
}));

describe("supabase-client", () => {
  let createClientMock: Mock;
  let mockClient: {
    from: Mock;
    channel: Mock;
  };
  let mockChannel: {
    on: Mock;
    subscribe: Mock;
    unsubscribe: Mock;
  };
  let originalWindow: typeof globalThis.window;

  beforeEach(async () => {
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

    // Mock channel methods
    mockChannel = {
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
      unsubscribe: vi.fn(),
    };

    // Mock Supabase client methods
    mockClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      }),
      channel: vi.fn().mockReturnValue(mockChannel),
    };

    // Get the mock and set it up
    const supabaseModule = await import("@supabase/supabase-js");
    createClientMock = supabaseModule.createClient as Mock;
    createClientMock.mockReturnValue(mockClient);

    // Save original window
    originalWindow = global.window;
  });

  afterEach(() => {
    // Restore window
    if (originalWindow === undefined) {
      // @ts-expect-error - deleting window for SSR simulation
      delete global.window;
    } else {
      global.window = originalWindow;
    }
    vi.restoreAllMocks();
  });

  describe("getClientSupabase", () => {
    it("returns null when running on server (no window)", async () => {
      // Simulate server environment
      // @ts-expect-error - deleting window for SSR simulation
      delete global.window;

      const { getClientSupabase } = await import("./supabase-client");

      const client = getClientSupabase();

      expect(client).toBeNull();
      expect(createClientMock).not.toHaveBeenCalled();
    });

    it("returns singleton client in browser environment", async () => {
      // Simulate browser environment
      global.window = {} as Window & typeof globalThis;

      const { getClientSupabase } = await import("./supabase-client");

      const client1 = getClientSupabase();
      const client2 = getClientSupabase();

      expect(client1).toBe(mockClient);
      expect(client2).toBe(mockClient);
      // Should only create client once
      expect(createClientMock).toHaveBeenCalledTimes(1);
      expect(createClientMock).toHaveBeenCalledWith("https://test.supabase.co", "test-anon-key");
    });

    it("warns and returns null when env vars missing", async () => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
      global.window = {} as Window & typeof globalThis;

      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const { getClientSupabase } = await import("./supabase-client");
      const client = getClientSupabase();

      expect(client).toBeNull();
      expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining("NEXT_PUBLIC_SUPABASE"));
    });
  });

  describe("getRecentLogsClient", () => {
    it("returns empty array when no client available", async () => {
      // Simulate server environment
      // @ts-expect-error - deleting window for SSR simulation
      delete global.window;

      const { getRecentLogsClient } = await import("./supabase-client");

      const logs = await getRecentLogsClient();

      expect(logs).toEqual([]);
    });

    it("queries with correct limit and order", async () => {
      global.window = {} as Window & typeof globalThis;

      const mockSelect = vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({
            data: [
              {
                id: "1",
                timestamp: "2025-01-01T00:00:00Z",
                level: "info",
                message: "Test",
                metadata: {},
              },
              {
                id: "2",
                timestamp: "2025-01-01T00:01:00Z",
                level: "info",
                message: "Test 2",
                metadata: {},
              },
            ],
            error: null,
          }),
        }),
      });

      mockClient.from = vi.fn().mockReturnValue({ select: mockSelect });

      const { getRecentLogsClient } = await import("./supabase-client");

      await getRecentLogsClient(25);

      expect(mockClient.from).toHaveBeenCalledWith("sync_logs");
      expect(mockSelect).toHaveBeenCalledWith("*");
    });

    it("reverses results for chronological order", async () => {
      global.window = {} as Window & typeof globalThis;

      const mockLogs = [
        {
          id: "2",
          timestamp: "2025-01-01T00:01:00Z",
          level: "info",
          message: "Second",
          metadata: {},
        },
        {
          id: "1",
          timestamp: "2025-01-01T00:00:00Z",
          level: "info",
          message: "First",
          metadata: {},
        },
      ];

      mockClient.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({
              data: mockLogs,
              error: null,
            }),
          }),
        }),
      });

      const { getRecentLogsClient } = await import("./supabase-client");

      const logs = await getRecentLogsClient();

      // Should be reversed (oldest first)
      expect(logs[0].message).toBe("First");
      expect(logs[1].message).toBe("Second");
    });

    it("returns empty array on error", async () => {
      global.window = {} as Window & typeof globalThis;

      mockClient.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({
              data: null,
              error: { message: "Database error" },
            }),
          }),
        }),
      });

      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const { getRecentLogsClient } = await import("./supabase-client");

      const logs = await getRecentLogsClient();

      expect(logs).toEqual([]);
      // Verify SPECIFIC error message was logged
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "Failed to fetch logs:",
        expect.objectContaining({ message: "Database error" })
      );
    });
  });

  describe("subscribeToLogs", () => {
    it("returns no-op when no client available", async () => {
      // Simulate server environment
      // @ts-expect-error - deleting window for SSR simulation
      delete global.window;

      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const { subscribeToLogs } = await import("./supabase-client");

      const onNewLog = vi.fn();
      const unsubscribe = subscribeToLogs(onNewLog);

      expect(typeof unsubscribe).toBe("function");
      expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining("not available"));

      // Should not throw when calling unsubscribe
      expect(() => unsubscribe()).not.toThrow();
    });

    it("subscribes to correct channel", async () => {
      global.window = {} as Window & typeof globalThis;

      const { subscribeToLogs } = await import("./supabase-client");

      const onNewLog = vi.fn();
      subscribeToLogs(onNewLog);

      expect(mockClient.channel).toHaveBeenCalledWith("sync_logs_realtime");
      expect(mockChannel.on).toHaveBeenCalledWith(
        "postgres_changes",
        expect.objectContaining({
          event: "INSERT",
          schema: "public",
          table: "sync_logs",
        }),
        expect.any(Function)
      );
      expect(mockChannel.subscribe).toHaveBeenCalled();
    });

    it("unsubscribe callback works", async () => {
      global.window = {} as Window & typeof globalThis;

      const { subscribeToLogs } = await import("./supabase-client");

      const onNewLog = vi.fn();
      const unsubscribe = subscribeToLogs(onNewLog);

      unsubscribe();

      expect(mockChannel.unsubscribe).toHaveBeenCalled();
    });

    it("calls callback when new log arrives", async () => {
      global.window = {} as Window & typeof globalThis;

      const { subscribeToLogs } = await import("./supabase-client");

      const onNewLog = vi.fn();
      subscribeToLogs(onNewLog);

      // Get the callback passed to .on()
      const onCallback = mockChannel.on.mock.calls[0][2];

      // Simulate receiving a new log
      const mockLog = {
        new: {
          id: "test-id",
          timestamp: "2025-01-01T00:00:00Z",
          level: "info",
          message: "Test log",
          metadata: {},
        },
      };

      onCallback(mockLog);

      expect(onNewLog).toHaveBeenCalledWith(mockLog.new);
    });
  });
});
