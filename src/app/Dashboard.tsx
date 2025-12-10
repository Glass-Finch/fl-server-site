"use client";

import { useState, useEffect } from "react";
import WaveformVisualizer from "./components/WaveformVisualizer";
import LogPanel, { generateLogsFromDomains, LogEntry } from "./components/LogPanel";
import DomainTable from "./components/DomainTable";

interface Track {
  name: string;
  artists: string;
  addedAt: string;
  spotifyUrl: string | null;
}

interface Domain {
  domain: string;
  trackName: string;
  costUsd: number;
  createdAt: string;
  registered: boolean;
  vercelAdded: boolean;
  verified: boolean;
  dnsConfigured: boolean;
  disabled: boolean;
  error: string | null;
  dnsOk?: boolean;
  dnsIp?: string;
  httpOk?: boolean;
  httpStatus?: number;
}

interface Props {
  initialTracks: Track[];
  initialDomains: Domain[];
  playlistId: string;
}

function formatTimeSince(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

export default function Dashboard({ initialTracks, initialDomains, playlistId }: Props) {
  const [domains, setDomains] = useState(initialDomains);
  const [checking, setChecking] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Generate logs from domain data on mount and when domains change
  useEffect(() => {
    const domainLogs = generateLogsFromDomains(domains);
    setLogs(domainLogs);
  }, [domains]);

  // Update last sync time display
  const [, forceUpdate] = useState({});
  useEffect(() => {
    const interval = setInterval(() => forceUpdate({}), 1000);
    return () => clearInterval(interval);
  }, []);

  async function checkStatus() {
    setChecking(true);
    try {
      const res = await fetch("/api/status?check=true");
      const data = await res.json();
      setDomains(data.domains);
      setLastSync(new Date());

      setLogs((prev) => [
        ...prev,
        {
          timestamp: new Date().toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          }),
          level: "info",
          message: "Status check completed. All systems nominal.",
        },
      ]);
    } catch (err) {
      console.error("Check failed:", err);
      setLogs((prev) => [
        ...prev,
        {
          timestamp: new Date().toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          }),
          level: "error",
          message: "Status check failed. The void stares back.",
        },
      ]);
    } finally {
      setChecking(false);
    }
  }

  const workingCount = domains.filter(
    (d) => d.verified && d.dnsConfigured
  ).length;

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="border-b border-[var(--copper-border)] px-6 py-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-medium tracking-wide">
            <span className="text-[var(--copper-light)]">AUDIOSCAPER</span>
            <span className="text-[var(--text-muted)]">_SYSTEMS</span>
            <span className="text-[var(--text-muted)] text-xs ml-2 font-normal opacity-60">
              v1.0
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[var(--copper)] text-lg">✦</span>
        </div>
      </header>

      {/* Main content with waveform spanning between panels */}
      <div className="flex h-[calc(100vh-41px)]">
        {/* Left Panel: SOURCE // AUDIO INPUT */}
        <div className="w-[380px] flex-shrink-0 flex flex-col bg-[var(--bg-panel)] border-r border-[var(--copper-border)]">
          {/* Section header */}
          <div className="px-5 py-3 border-b border-[var(--copper-border)]">
            <h2 className="text-xs font-medium tracking-wider text-[var(--text-muted)]">
              SOURCE{" "}
              <span className="text-[var(--copper)]">{"//"}</span>{" "}
              AUDIO INPUT
            </h2>
          </div>

          {/* Spotify embed container */}
          <div className="px-5 py-4 flex-shrink-0">
            <div className="rounded border border-[var(--copper-border)] overflow-hidden">
              <iframe
                src={`https://open.spotify.com/embed/playlist/${playlistId}?utm_source=generator&theme=0`}
                width="100%"
                height="352"
                frameBorder="0"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
              />
            </div>
          </div>

          {/* Audio Visualizer label */}
          <div className="px-5 py-2">
            <span className="text-[10px] font-medium tracking-wider text-[var(--text-muted)] uppercase">
              Audio Visualizer
            </span>
          </div>

          {/* Spacer */}
          <div className="flex-1" />

          {/* Status footer */}
          <div className="px-5 py-4 border-t border-[var(--copper-border)]">
            <div className="flex items-center justify-between text-[10px] mb-3">
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--status-live)]"
                  style={{ animation: "status-pulse 2s ease-in-out infinite" }}
                />
                <span className="text-[var(--text-muted)] uppercase tracking-wider">
                  Monitoring:{" "}
                  <span className="text-[var(--text-primary)]">Active</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] mb-4">
              <span className="text-[var(--text-muted)] uppercase tracking-wider">
                Last Sync:{" "}
                <span className="text-[var(--text-primary)]">
                  {lastSync ? formatTimeSince(lastSync) : "—"}
                </span>
              </span>
            </div>

            {/* Status box */}
            <div className="border border-[var(--copper-border)] rounded p-3 bg-[var(--bg-elevated)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1">
                Status
              </div>
              <div className="text-xs text-[var(--copper-light)] font-mono">
                {domains.length > 0
                  ? `${workingCount}/${domains.length} DOMAINS LIVE`
                  : "AWAITING SIGNAL"
                }
              </div>
            </div>
          </div>
        </div>

        {/* Center Waveform Bridge */}
        <div className="w-[100px] flex-shrink-0 flex flex-col items-center justify-center relative bg-[var(--bg-primary)]">
          {/* Top copper connector */}
          <div className="absolute top-[200px] left-0 right-0 flex items-center justify-center">
            <div className="w-8 h-8 rounded-full border-2 border-[var(--copper)] bg-[var(--bg-primary)] flex items-center justify-center">
              <div className="w-4 h-4 rounded-full bg-[var(--copper-dark)]" />
            </div>
          </div>

          {/* Vertical waveform */}
          <div className="flex-1 flex items-center">
            <WaveformVisualizer isActive={true} barCount={32} orientation="vertical" />
          </div>

          {/* Bottom copper connector */}
          <div className="absolute bottom-[200px] left-0 right-0 flex items-center justify-center">
            <div className="w-8 h-8 rounded-full border-2 border-[var(--copper)] bg-[var(--bg-primary)] flex items-center justify-center">
              <div className="w-4 h-4 rounded-full bg-[var(--copper-dark)]" />
            </div>
          </div>

          {/* Connecting lines */}
          <div className="absolute top-[232px] bottom-[232px] left-1/2 w-[2px] bg-gradient-to-b from-[var(--copper)] via-[var(--copper-glow)] to-[var(--copper)] -translate-x-1/2" />
        </div>

        {/* Right Panel: MACHINERY // DOMAIN REGISTRY */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-panel)] border-l border-[var(--copper-border)]">
          {/* Section header */}
          <div className="px-5 py-3 border-b border-[var(--copper-border)] flex items-center justify-between">
            <h2 className="text-xs font-medium tracking-wider text-[var(--text-muted)]">
              MACHINERY{" "}
              <span className="text-[var(--copper)]">{"//"}</span>{" "}
              DOMAIN REGISTRY & DEPLOYMENT
            </h2>
            <button
              onClick={checkStatus}
              disabled={checking}
              className="px-3 py-1 text-[10px] uppercase tracking-wider bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--copper)] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
            >
              {checking ? "Checking..." : "Refresh"}
            </button>
          </div>

          {/* Domain table */}
          <div className="flex-1 p-5 overflow-hidden flex flex-col gap-4">
            <DomainTable domains={domains} />

            {/* Log panel */}
            <LogPanel logs={logs} maxHeight="140px" />
          </div>
        </div>
      </div>

      {/* Decorative corner elements */}
      <div className="fixed top-0 left-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M0 16 L0 0 L16 0" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
      <div className="fixed top-0 right-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M48 16 L48 0 L32 0" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
      <div className="fixed bottom-0 left-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M0 32 L0 48 L16 48" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
      <div className="fixed bottom-0 right-0 w-12 h-12 pointer-events-none">
        <svg viewBox="0 0 48 48" className="w-full h-full opacity-40">
          <path d="M48 32 L48 48 L32 48" stroke="var(--copper)" strokeWidth="1" fill="none" />
        </svg>
      </div>
    </div>
  );
}
