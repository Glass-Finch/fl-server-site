"use client";

import { useState } from "react";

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

function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function StatusBadge({ ok, pending, label }: { ok: boolean; pending?: boolean; label: string }) {
  if (pending) {
    return <span className="px-2 py-0.5 text-xs rounded bg-gray-700 text-gray-400">{label}</span>;
  }
  return (
    <span className={`px-2 py-0.5 text-xs rounded ${ok ? "bg-green-900 text-green-300" : "bg-red-900 text-red-300"}`}>
      {label}
    </span>
  );
}

function DomainRow({ domain, expanded, onToggle }: { domain: Domain; expanded: boolean; onToggle: () => void }) {
  const hasLiveChecks = domain.httpOk !== undefined;
  const isWorking = hasLiveChecks ? domain.httpOk : (domain.verified && domain.dnsConfigured);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  return (
    <div className="border-b border-gray-800 last:border-0">
      <div
        className="flex items-center gap-4 px-4 py-3 cursor-pointer hover:bg-gray-800/50"
        onClick={onToggle}
      >
        {/* Status indicator */}
        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
          hasLiveChecks
            ? (domain.httpOk ? "bg-green-500" : "bg-red-500")
            : "bg-gray-500"
        }`} />

        {/* Domain name */}
        <a
          href={`https://${domain.domain}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-blue-400 hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {domain.domain}
        </a>

        {/* Track name */}
        <span className="text-gray-500 text-sm truncate flex-1">
          {domain.trackName}
        </span>

        {/* Cost */}
        <span className="text-gray-500 text-sm">
          ${domain.costUsd.toFixed(2)}
        </span>

        {/* Expand arrow */}
        <span className={`text-gray-500 transition-transform ${expanded ? "rotate-180" : ""}`}>
          ▼
        </span>
      </div>

      {expanded && (
        <div className="px-4 pb-4 pt-2 bg-gray-900/50">
          <div className="flex gap-4">
            {/* Site preview */}
            <div className="w-64 h-40 rounded border border-gray-700 bg-gray-800 overflow-hidden flex-shrink-0 relative">
              {!iframeLoaded && (
                <div className="absolute inset-0 flex items-center justify-center text-gray-500 text-sm">
                  Loading preview...
                </div>
              )}
              <iframe
                src={`https://${domain.domain}`}
                className={`w-full h-full bg-white ${iframeLoaded ? "" : "opacity-0"}`}
                sandbox="allow-scripts allow-same-origin"
                loading="lazy"
                onLoad={() => setIframeLoaded(true)}
              />
            </div>

            {/* Details */}
            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap gap-2">
                <StatusBadge ok={domain.registered} label="Registered" />
                <StatusBadge ok={domain.vercelAdded} label="Vercel" />
                <StatusBadge ok={domain.verified} label="Verified" />
                <StatusBadge
                  ok={hasLiveChecks ? domain.dnsOk! : domain.dnsConfigured}
                  pending={!hasLiveChecks && !domain.dnsConfigured}
                  label={domain.dnsIp ? `DNS: ${domain.dnsIp}` : "DNS"}
                />
                <StatusBadge
                  ok={hasLiveChecks ? domain.httpOk! : false}
                  pending={!hasLiveChecks}
                  label={domain.httpStatus ? `HTTP: ${domain.httpStatus}` : "HTTP"}
                />
              </div>

              <div className="text-sm text-gray-400">
                Added {formatDate(domain.createdAt)}
              </div>

              {domain.error && (
                <div className="text-sm text-red-400 bg-red-950/50 px-2 py-1 rounded">
                  {domain.error}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard({ initialTracks, initialDomains, playlistId }: Props) {
  const [domains, setDomains] = useState(initialDomains);
  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [expandedDomain, setExpandedDomain] = useState<string | null>(null);

  async function checkStatus() {
    setChecking(true);
    try {
      const res = await fetch("/api/status?check=true");
      const data = await res.json();
      setDomains(data.domains);
      setLastChecked(new Date().toLocaleTimeString());
    } catch (err) {
      console.error("Check failed:", err);
    } finally {
      setChecking(false);
    }
  }

  const hasLiveChecks = domains.some((d) => d.httpOk !== undefined);
  const workingCount = hasLiveChecks
    ? domains.filter((d) => d.httpOk && !d.disabled).length
    : domains.filter((d) => d.verified && d.dnsConfigured && !d.disabled).length;

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <div className="flex">
        {/* Left sidebar - Spotify Player */}
        <div className="w-80 flex-shrink-0 border-r border-gray-800 p-6 sticky top-0 h-screen">
          <h1 className="text-xl font-bold mb-6">Domain Roulette</h1>

          <div className="mb-4">
            <a
              href={`https://open.spotify.com/playlist/${playlistId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-green-500 hover:text-green-400"
            >
              Open in Spotify →
            </a>
          </div>

          <iframe
            src={`https://open.spotify.com/embed/playlist/${playlistId}?utm_source=generator&theme=0`}
            width="100%"
            height="480"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="rounded-lg"
          />

          <div className="mt-6 text-xs text-gray-500">
            Tracks are processed when added to the playlist. New songs trigger domain registration automatically.
          </div>
        </div>

        {/* Main content */}
        <div className="flex-1 p-6">
          {/* Domains header */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">
                Domains
                <span className="text-sm font-normal text-gray-500 ml-2">
                  {workingCount}/{domains.length} {hasLiveChecks ? "reachable" : "configured"}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-3">
              {lastChecked && (
                <span className="text-xs text-gray-500">
                  Last check: {lastChecked}
                </span>
              )}
              <button
                onClick={checkStatus}
                disabled={checking}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-500 rounded text-sm font-medium transition-colors"
              >
                {checking ? "Checking..." : "Check All"}
              </button>
            </div>
          </div>

          {/* Domains list */}
          <div className="bg-gray-900 rounded-lg border border-gray-800">
            {domains.length === 0 ? (
              <div className="px-4 py-8 text-center text-gray-500">
                No domains registered yet. Add a song to the playlist to get started.
              </div>
            ) : (
              domains.map((domain) => (
                <DomainRow
                  key={domain.domain}
                  domain={domain}
                  expanded={expandedDomain === domain.domain}
                  onToggle={() => setExpandedDomain(
                    expandedDomain === domain.domain ? null : domain.domain
                  )}
                />
              ))
            )}
          </div>

          {/* Recent activity */}
          <div className="mt-8">
            <h2 className="text-lg font-semibold mb-4">Recent Tracks</h2>
            <div className="bg-gray-900 rounded-lg border border-gray-800">
              {initialTracks.map((track, i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 px-4 py-3 border-b border-gray-800 last:border-0"
                >
                  <span className="text-gray-500 text-sm w-6">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{track.name}</div>
                    <div className="text-gray-500 text-sm truncate">{track.artists}</div>
                  </div>
                  {track.spotifyUrl && (
                    <a
                      href={track.spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-green-500 hover:text-green-400 text-sm"
                    >
                      Play
                    </a>
                  )}
                  <span className="text-gray-500 text-xs">
                    {formatDate(track.addedAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
