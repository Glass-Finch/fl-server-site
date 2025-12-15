/**
 * Shared log styling constants for log panels
 */

import type { LogLevel } from "@/hooks/useSyncLogs";

export const levelColors: Record<LogLevel, string> = {
  info: "var(--text-muted)",
  warn: "var(--status-propagating)",
  error: "var(--status-failed)",
  success: "var(--status-live)",
};

export const levelPrefixes: Record<LogLevel, string> = {
  info: "",
  warn: "WARN: ",
  error: "ERROR: ",
  success: "",
};
