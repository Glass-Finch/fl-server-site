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
  // Live check results (only present after clicking Check Status)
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

function SpotifyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
    </svg>
  );
}

function StatusDot({
  ok,
  pending,
  label,
}: {
  ok: boolean;
  pending?: boolean;
  label: string;
}) {
  const color = pending
    ? "bg-gray-400"
    : ok
      ? "bg-green-500"
      : "bg-red-500";

  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className={`w-2 h-2 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function DomainCard({ domain }: { domain: Domain }) {
  const date = new Date(domain.createdAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const hasLiveChecks = domain.dnsOk !== undefined;
  const [iframeError, setIframeError] = useState(false);

  return (
    <div className="border border-gray-700 rounded-lg p-4 bg-gray-900">
      <div className="flex justify-between items-start mb-2">
        <a
          href={`https://${domain.domain}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-lg font-mono text-blue-400 hover:underline"
        >
          {domain.domain}
        </a>
        {domain.disabled && (
          <span className="text-xs bg-red-900 text-red-300 px-2 py-0.5 rounded">
            Disabled
          </span>
        )}
      </div>

      <p className="text-gray-400 text-sm mb-3">
        &ldquo;{domain.trackName}&rdquo; &middot; ${domain.costUsd.toFixed(2)} &middot; {date}
      </p>

      <div className="flex flex-wrap gap-3 mb-4">
        <StatusDot ok={domain.registered} label="Registered" />
        <StatusDot ok={domain.vercelAdded} label="Vercel" />
        <StatusDot ok={domain.verified} label="Verified" />
        <StatusDot
          ok={hasLiveChecks ? domain.dnsOk! : domain.dnsConfigured}
          pending={!hasLiveChecks && !domain.dnsConfigured}
          label={hasLiveChecks && domain.dnsIp ? `DNS (${domain.dnsIp})` : "DNS"}
        />
        <StatusDot
          ok={hasLiveChecks ? domain.httpOk! : false}
          pending={!hasLiveChecks}
          label={hasLiveChecks && domain.httpStatus ? `HTTP (${domain.httpStatus})` : "HTTP"}
        />
      </div>

      {/* Site Preview */}
      <div className="mt-4 rounded overflow-hidden border border-gray-700 bg-gray-800">
        {!iframeError ? (
          <iframe
            src={`https://${domain.domain}`}
            className="w-full h-48 bg-white"
            sandbox="allow-scripts allow-same-origin"
            loading="lazy"
            onError={() => setIframeError(true)}
          />
        ) : (
          <div className="w-full h-48 flex items-center justify-center text-gray-500">
            <a
              href={`https://${domain.domain}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-400 hover:underline"
            >
              Visit site &rarr;
            </a>
          </div>
        )}
      </div>

      {domain.error && (
        <p className="mt-3 text-sm text-red-400 bg-red-950 p-2 rounded">
          {domain.error}
        </p>
      )}
    </div>
  );
}

export default function Dashboard({ initialTracks, initialDomains, playlistId }: Props) {
  const [tracks] = useState(initialTracks);
  const [domains, setDomains] = useState(initialDomains);
  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);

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

  // Calculate summary based on live checks if available, otherwise DB flags
  const hasLiveChecks = domains.some((d) => d.httpOk !== undefined);
  const summary = {
    total: domains.length,
    active: hasLiveChecks
      ? domains.filter((d) => d.httpOk && !d.disabled).length
      : domains.filter((d) => d.verified && d.dnsConfigured && !d.disabled).length,
    pending: hasLiveChecks
      ? domains.filter((d) => !d.httpOk && !d.disabled).length
      : domains.filter((d) => !d.verified || !d.dnsConfigured).length,
    disabled: domains.filter((d) => d.disabled).length,
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold mb-8">Domain Roulette</h1>

        {/* Spotify Playlist Embed */}
        <section className="mb-10">
          <div className="flex items-center gap-2 mb-4">
            <SpotifyIcon className="w-6 h-6 text-green-500" />
            <h2 className="text-xl font-semibold text-gray-300">Playlist</h2>
            <a
              href={`https://open.spotify.com/playlist/${playlistId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-blue-400 hover:underline ml-auto"
            >
              Open in Spotify &rarr;
            </a>
          </div>
          <iframe
            src={`https://open.spotify.com/embed/playlist/${playlistId}?utm_source=generator&theme=0`}
            width="100%"
            height="152"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="rounded-lg"
          />
        </section>

        {/* Recent Tracks */}
        <section className="mb-10">
          <h2 className="text-xl font-semibold mb-4 text-gray-300">
            Recent Tracks
          </h2>
          <div className="bg-gray-900 rounded-lg border border-gray-700">
            {tracks.map((track, i) => (
              <div
                key={i}
                className="px-4 py-3 border-b border-gray-800 last:border-0 flex items-center gap-3"
              >
                <span className="text-gray-500 w-6">{i + 1}.</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium truncate">{track.name}</span>
                    {track.spotifyUrl && (
                      <a
                        href={track.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-green-500 hover:text-green-400 flex-shrink-0"
                        title="Open in Spotify"
                      >
                        <SpotifyIcon className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                  <div className="text-gray-500 text-sm">
                    {track.artists}
                  </div>
                </div>
                <span className="text-gray-500 text-sm whitespace-nowrap">
                  {new Date(track.addedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            ))}
            {tracks.length === 0 && (
              <p className="px-4 py-3 text-gray-500">No tracks found</p>
            )}
          </div>
        </section>

        {/* Domains */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-gray-300">
              Registered Domains
              <span className="text-sm font-normal text-gray-500 ml-2">
                ({summary.active} {hasLiveChecks ? "reachable" : "active"}, {summary.pending} {hasLiveChecks ? "unreachable" : "pending"}
                {summary.disabled > 0 && `, ${summary.disabled} disabled`})
              </span>
            </h2>
            <div className="flex items-center gap-3">
              {lastChecked && (
                <span className="text-sm text-gray-500">
                  Checked {lastChecked}
                </span>
              )}
              <button
                onClick={checkStatus}
                disabled={checking}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-500 rounded-lg text-sm font-medium transition-colors"
              >
                {checking ? "Checking..." : "Check Status"}
              </button>
            </div>
          </div>

          <div className="grid gap-4">
            {domains.map((domain) => (
              <DomainCard key={domain.domain} domain={domain} />
            ))}
            {domains.length === 0 && (
              <p className="text-gray-500 bg-gray-900 rounded-lg p-4 border border-gray-700">
                No domains registered yet
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
