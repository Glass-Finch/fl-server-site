/**
 * useSyncLogs Hook
 *
 * Reusable hook for subscribing to sync logs from Supabase.
 * Fetches initial logs and subscribes to realtime updates.
 *
 * Used by: LogPanel, CommandLogPanel
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import {
  getRecentLogsClient,
  subscribeToLogs,
  SyncLog,
  LogLevel,
} from "@/lib/supabase-client";

export interface LogEntry {
  id?: string;
  timestamp: string;
  level: LogLevel;
  message: string;
  isCommand?: boolean; // For CLI-style display (user commands start with ">")
}

export interface UseSyncLogsResult {
  logs: LogEntry[];
  isConnected: boolean;
  isLoading: boolean;
  error: Error | null;
  addLocalLog: (level: LogLevel, message: string, isCommand?: boolean) => void;
  clearLogs: () => void;
}

/**
 * Format ISO timestamp to HH:MM:SS
 */
function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/**
 * Convert SyncLog from Supabase to LogEntry
 */
function syncLogToLogEntry(log: SyncLog): LogEntry {
  return {
    id: log.id,
    timestamp: formatTimestamp(log.timestamp),
    level: log.level,
    message: log.message,
    isCommand: false,
  };
}

/**
 * Hook for subscribing to sync logs
 *
 * @param maxLogs - Maximum number of logs to keep in state (default: 100)
 * @param initialFetchCount - Number of initial logs to fetch (default: 50)
 */
export function useSyncLogs(
  maxLogs: number = 100,
  initialFetchCount: number = 50
): UseSyncLogsResult {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Fetch initial logs and subscribe to realtime updates
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    async function initLogs() {
      setIsLoading(true);

      try {
        // Fetch initial logs
        const initialLogs = await getRecentLogsClient(initialFetchCount);
        const entries = initialLogs.map(syncLogToLogEntry);
        setLogs(entries);

        // Subscribe to new logs
        unsubscribe = subscribeToLogs((newLog) => {
          const entry = syncLogToLogEntry(newLog);
          setLogs((prev) => {
            const newLogs = [...prev, entry];
            return newLogs.slice(-maxLogs);
          });
        });

        setIsConnected(true);
      } catch (err) {
        console.error("Failed to initialize logs:", err);
        setIsConnected(false);
        setError(err instanceof Error ? err : new Error("Failed to initialize logs"));
      } finally {
        setIsLoading(false);
      }
    }

    initLogs();

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [maxLogs, initialFetchCount]);

  /**
   * Add a local log entry (for CLI commands, local feedback)
   * These are only stored in local state, not persisted to DB
   */
  const addLocalLog = useCallback(
    (level: LogLevel, message: string, isCommand: boolean = false) => {
      const entry: LogEntry = {
        timestamp: formatTimestamp(new Date().toISOString()),
        level,
        message,
        isCommand,
      };
      setLogs((prev) => {
        const newLogs = [...prev, entry];
        return newLogs.slice(-maxLogs);
      });
    },
    [maxLogs]
  );

  /**
   * Clear all logs (for debugging/reset)
   */
  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  return {
    logs,
    isConnected,
    isLoading,
    error,
    addLocalLog,
    clearLogs,
  };
}

// Re-export types for convenience
export type { LogLevel };
