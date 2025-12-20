/**
 * Centralized Logging Utility
 *
 * Wraps insertLog() for Supabase persistence with consistent console formatting.
 * Supports debug mode via DEBUG_MODE environment variable.
 */

import { insertLog, type LogLevel } from "./supabase";

export type { LogLevel };

export interface LogContext {
  fn?: string;
  params?: Record<string, unknown>;
  duration?: number;
  [key: string]: unknown;
}

/**
 * Check if debug mode is enabled
 */
export function isDebugMode(): boolean {
  return process.env.DEBUG_MODE === "true";
}

/**
 * Format timestamp for console output
 */
function formatTimestamp(): string {
  return new Date().toISOString().slice(11, 23); // HH:mm:ss.SSS
}

/**
 * Extract message and stack from unknown error
 */
export function formatError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: error.message, stack: error.stack };
  }
  return { message: String(error) };
}

/**
 * Format context for console output (compact JSON)
 */
function formatContext(context?: LogContext): string {
  if (!context || Object.keys(context).length === 0) return "";
  return " " + JSON.stringify(context);
}

/**
 * Log a message with optional context
 * - Writes to Supabase via insertLog()
 * - Outputs to console with formatting
 * - In debug mode: all levels shown
 * - In production: only warn/error shown
 */
export async function log(level: LogLevel, message: string, context?: LogContext): Promise<void> {
  const timestamp = formatTimestamp();
  const contextStr = formatContext(context);
  const prefix = `[${level.toUpperCase()}] [${timestamp}]`;

  // Console output based on level and debug mode
  const debugMode = isDebugMode();

  if (level === "error") {
    console.error(`${prefix} ${message}${contextStr}`);
  } else if (level === "warn") {
    console.warn(`${prefix} ${message}${contextStr}`);
  } else if (debugMode) {
    // In debug mode, show info and debug levels
    if (level === "info") {
      console.info(`${prefix} ${message}${contextStr}`);
    } else {
      console.debug(`${prefix} ${message}${contextStr}`);
    }
  }
  // In production, info/debug are silent on console but still go to Supabase

  // Persist to Supabase
  await insertLog(level, message, context ?? {});
}

/**
 * Log an error with context
 * Convenience wrapper for error logging with consistent formatting
 */
export async function logError(
  fn: string,
  error: unknown,
  data?: Record<string, unknown>
): Promise<void> {
  const { message, stack } = formatError(error);
  const debugMode = isDebugMode();

  const context: LogContext = {
    fn,
    ...data,
  };

  // Include stack trace in debug mode
  if (debugMode && stack) {
    context.stack = stack;
  }

  await log("error", `${fn}: ${message}`, context);
}
