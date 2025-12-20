/**
 * Logger Utility Tests
 *
 * Tests the centralized logging utility including:
 * - Console output formatting
 * - Debug mode behavior
 * - insertLog integration
 * - Error formatting
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { log, logError, formatError, isDebugMode } from "./logger";
import * as supabase from "./supabase";

// Mock insertLog
vi.mock("./supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof supabase>();
  return {
    ...actual,
    insertLog: vi.fn(),
  };
});

describe("logger", () => {
  const mockInsertLog = vi.mocked(supabase.insertLog);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DEBUG_MODE", "false");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("isDebugMode", () => {
    it("returns false when DEBUG_MODE is not set", () => {
      vi.stubEnv("DEBUG_MODE", "");
      expect(isDebugMode()).toBe(false);
    });

    it("returns false when DEBUG_MODE is 'false'", () => {
      vi.stubEnv("DEBUG_MODE", "false");
      expect(isDebugMode()).toBe(false);
    });

    it("returns true when DEBUG_MODE is 'true'", () => {
      vi.stubEnv("DEBUG_MODE", "true");
      expect(isDebugMode()).toBe(true);
    });
  });

  describe("formatError", () => {
    it("extracts message and stack from Error", () => {
      const error = new Error("test error");
      const result = formatError(error);

      expect(result.message).toBe("test error");
      expect(result.stack).toContain("test error");
    });

    it("converts non-Error to string", () => {
      const result = formatError("string error");
      expect(result.message).toBe("string error");
      expect(result.stack).toBeUndefined();
    });

    it("handles null/undefined", () => {
      expect(formatError(null).message).toBe("null");
      expect(formatError(undefined).message).toBe("undefined");
    });

    it("handles objects", () => {
      const result = formatError({ code: 500 });
      expect(result.message).toBe("[object Object]");
    });
  });

  describe("log", () => {
    it("calls insertLog with correct parameters", async () => {
      await log("info", "test message", { fn: "testFn" });

      expect(mockInsertLog).toHaveBeenCalledWith("info", "test message", {
        fn: "testFn",
      });
    });

    it("calls insertLog with empty object when no context", async () => {
      await log("info", "test message");

      expect(mockInsertLog).toHaveBeenCalledWith("info", "test message", {});
    });

    it("logs error level to console.error", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      await log("error", "error message");

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[ERROR\] \[\d{2}:\d{2}:\d{2}\.\d{3}\] error message/)
      );

      consoleSpy.mockRestore();
    });

    it("logs warn level to console.warn", async () => {
      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      await log("warn", "warning message");

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[WARN\] \[\d{2}:\d{2}:\d{2}\.\d{3}\] warning message/)
      );

      consoleSpy.mockRestore();
    });

    it("suppresses info level in production mode", async () => {
      vi.stubEnv("DEBUG_MODE", "false");
      const consoleSpy = vi.spyOn(console, "info").mockImplementation(() => {});

      await log("info", "info message");

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(mockInsertLog).toHaveBeenCalledWith("info", "info message", {}); // Still persisted to Supabase

      consoleSpy.mockRestore();
    });

    it("shows info level in debug mode", async () => {
      vi.stubEnv("DEBUG_MODE", "true");
      const consoleSpy = vi.spyOn(console, "info").mockImplementation(() => {});

      await log("info", "info message");

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[INFO\] \[\d{2}:\d{2}:\d{2}\.\d{3}\] info message/)
      );

      consoleSpy.mockRestore();
    });

    it("includes context in console output", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      await log("error", "error message", { fn: "myFunc", duration: 100 });

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('{"fn":"myFunc","duration":100}')
      );

      consoleSpy.mockRestore();
    });
  });

  describe("logError", () => {
    it("formats error with function name", async () => {
      const error = new Error("something broke");

      await logError("myFunction", error);

      expect(mockInsertLog).toHaveBeenCalledWith(
        "error",
        "myFunction: something broke",
        expect.objectContaining({ fn: "myFunction" })
      );
    });

    it("includes additional data in context", async () => {
      const error = new Error("failed");

      await logError("myFunction", error, { userId: "123", action: "save" });

      expect(mockInsertLog).toHaveBeenCalledWith(
        "error",
        "myFunction: failed",
        expect.objectContaining({
          fn: "myFunction",
          userId: "123",
          action: "save",
        })
      );
    });

    it("includes stack trace in debug mode", async () => {
      vi.stubEnv("DEBUG_MODE", "true");
      const error = new Error("debug error");

      await logError("myFunction", error);

      expect(mockInsertLog).toHaveBeenCalledWith(
        "error",
        "myFunction: debug error",
        expect.objectContaining({
          fn: "myFunction",
          stack: expect.stringContaining("debug error"),
        })
      );
    });

    it("excludes stack trace in production mode", async () => {
      vi.stubEnv("DEBUG_MODE", "false");
      const error = new Error("prod error");

      await logError("myFunction", error);

      const callArgs = mockInsertLog.mock.calls[0];
      expect(callArgs[2]).not.toHaveProperty("stack");
    });

    it("handles string errors", async () => {
      await logError("myFunction", "string error");

      expect(mockInsertLog).toHaveBeenCalledWith(
        "error",
        "myFunction: string error",
        expect.objectContaining({ fn: "myFunction" })
      );
    });
  });
});
