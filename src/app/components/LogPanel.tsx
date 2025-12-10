"use client";

import { useEffect, useRef } from "react";

export interface LogEntry {
  timestamp: string;
  level: "info" | "warn" | "error" | "success";
  message: string;
}

interface LogPanelProps {
  logs: LogEntry[];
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

export default function LogPanel({ logs, maxHeight = "180px" }: LogPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div
      className="bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded-sm overflow-hidden"
      style={{
        boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.3)",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          LOG:
        </span>
        <span className="text-[10px] font-mono text-[var(--copper)]">
          {logs.length} entries
        </span>
      </div>

      {/* Log content */}
      <div
        ref={scrollRef}
        className="overflow-y-auto p-3 font-mono text-[11px] leading-relaxed"
        style={{ maxHeight }}
      >
        {logs.length === 0 ? (
          <div className="text-[var(--text-muted)] italic text-center py-4">
            The silence before the first event...
          </div>
        ) : (
          logs.map((log, i) => (
            <div key={i} className="flex gap-2 hover:bg-[var(--bg-elevated)]/30 -mx-1 px-1 rounded">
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

// Helper function to generate logs from domain data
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
