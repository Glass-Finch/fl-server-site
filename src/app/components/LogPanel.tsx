"use client";

import { useEffect, useRef, useState } from "react";
import {
  getRecentLogsClient,
  subscribeToLogs,
  SyncLog,
  LogLevel,
} from "@/lib/supabase-client";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
}

interface LogPanelProps {
  logs?: LogEntry[]; // Legacy prop for backwards compatibility
  maxHeight?: string;
}

const levelColors = {
  info: "var(--text-muted)",
  warn: "var(--status-propagating)",
  error: "var(--status-failed)",
  success: "var(--status-live)",
};

const levelPrefixes = {
  info: "",
  warn: "WARN: ",
  error: "ERROR: ",
  success: "",
};

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function syncLogToLogEntry(log: SyncLog): LogEntry {
  return {
    timestamp: formatTimestamp(log.timestamp),
    level: log.level,
    message: log.message,
  };
}

export default function LogPanel({ logs: legacyLogs, maxHeight = "180px" }: LogPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch initial logs and subscribe to realtime updates
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    async function initLogs() {
      setIsLoading(true);

      try {
        // Fetch initial logs
        const initialLogs = await getRecentLogsClient(50);
        const entries = initialLogs.map(syncLogToLogEntry);
        setLogs(entries);

        // Subscribe to new logs
        unsubscribe = subscribeToLogs((newLog) => {
          const entry = syncLogToLogEntry(newLog);
          setLogs((prev) => [...prev.slice(-99), entry]); // Keep last 100 logs
        });

        setIsConnected(true);
      } catch (err) {
        console.error("Failed to initialize logs:", err);
        setIsConnected(false);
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
  }, []);

  // Use legacy logs if provided and no realtime logs yet
  const displayLogs = logs.length > 0 ? logs : (legacyLogs || []);

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [displayLogs]);

  return (
    <div
      className="bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded-sm overflow-hidden"
      style={{
        boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.3)",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            LOG:
          </span>
          {/* Connection indicator */}
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: isConnected ? "var(--status-live)" : "var(--status-failed)",
              animation: isConnected ? "status-pulse 2s ease-in-out infinite" : "none",
            }}
            title={isConnected ? "Connected to realtime" : "Disconnected"}
          />
        </div>
        <span className="text-[10px] font-mono text-[var(--copper)]">
          {displayLogs.length} entries
        </span>
      </div>

      {/* Log content */}
      <div
        ref={scrollRef}
        className="overflow-y-auto p-3 font-mono text-[11px] leading-relaxed"
        style={{ maxHeight }}
      >
        {isLoading ? (
          <div className="text-[var(--text-muted)] italic text-center py-4">
            Connecting to system logs...
          </div>
        ) : displayLogs.length === 0 ? (
          <div className="text-[var(--text-muted)] italic text-center py-4">
            The silence before the first event...
          </div>
        ) : (
          displayLogs.map((log, i) => (
            <div
              key={i}
              className="flex gap-2 hover:bg-[var(--bg-elevated)]/30 -mx-1 px-1 rounded animate-fade-in"
            >
              <span className="text-[var(--copper-dark)] flex-shrink-0 select-none">
                [{log.timestamp}]
              </span>
              <span style={{ color: levelColors[log.level] }}>
                {levelPrefixes[log.level]}
                {log.message}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// Helper function to generate logs from domain data (for initial/fallback display)
export function generateLogsFromDomains(domains: Array<{
  domain: string;
  trackName: string;
  createdAt: string;
  registered: boolean;
  vercelAdded: boolean;
  verified: boolean;
  dnsConfigured: boolean;
  error: string | null;
}>): LogEntry[] {
  const logs: LogEntry[] = [];

  domains.forEach(domain => {
    const time = new Date(domain.createdAt);
    const timeStr = time.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });

    // Track detected
    logs.push({
      timestamp: timeStr,
      level: "info",
      message: `New track detected: "${domain.trackName}". Sanitizing string...`,
    });

    // Domain registration
    if (domain.registered) {
      logs.push({
        timestamp: timeStr,
        level: "success",
        message: `Domain ${domain.domain} registered successfully`,
      });
    }

    // Vercel added
    if (domain.vercelAdded) {
      logs.push({
        timestamp: timeStr,
        level: "info",
        message: `Domain ${domain.domain} added to Vercel project`,
      });
    }

    // Verification
    if (domain.verified) {
      logs.push({
        timestamp: timeStr,
        level: "success",
        message: `Domain ${domain.domain} verified`,
      });
    }

    // DNS configured
    if (domain.dnsConfigured) {
      logs.push({
        timestamp: timeStr,
        level: "success",
        message: `DNS configured for ${domain.domain}`,
      });
    }

    // Error
    if (domain.error) {
      logs.push({
        timestamp: timeStr,
        level: "error",
        message: `${domain.domain}: ${domain.error}`,
      });
    }
  });

  // Sort by timestamp and limit
  return logs.slice(-20);
}
