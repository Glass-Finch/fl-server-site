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
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getDomainState(domain: Domain, hasLiveChecks: boolean): "exists" | "trying" | "resting" {
  if (hasLiveChecks) {
    if (domain.httpOk) return "exists";
    if (domain.dnsOk) return "trying";
    return "resting";
  }
  if (domain.verified && domain.dnsConfigured) return "exists";
  if (domain.vercelAdded) return "trying";
  return "resting";
}

function DomainRow({ domain, expanded, onToggle }: { domain: Domain; expanded: boolean; onToggle: () => void }) {
  const hasLiveChecks = domain.httpOk !== undefined;
  const state = getDomainState(domain, hasLiveChecks);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const stateColor = {
    exists: "bg-[var(--green)]",
    trying: "bg-[var(--orange)]",
    resting: "bg-[var(--pink)]",
  }[state];

  const stateText = {
    exists: "This domain exists",
    trying: "This domain is trying",
    resting: "This domain is resting",
  }[state];

  return (
    <div className="border-b border-[var(--bg-elevated)] last:border-0">
      <div
        className="flex items-center gap-4 px-5 py-4 cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors duration-150"
        onClick={onToggle}
      >
        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${stateColor}`} />

        <a
          href={`https://${domain.domain}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-[var(--cyan)] hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {domain.domain}
        </a>

        <span className="text-[var(--text-muted)] text-sm truncate flex-1">
          {domain.trackName}
        </span>

        <span className="text-[var(--text-muted)] text-sm font-mono">
          ${domain.costUsd.toFixed(2)}
        </span>

        <span className={`text-[var(--text-muted)] text-xs transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}>
          ▼
        </span>
      </div>

      {expanded && (
        <div className="px-5 pb-5 pt-2">
          <div className="flex gap-5">
            <div className="w-72 h-44 rounded border border-[var(--bg-elevated)] bg-[var(--bg-secondary)] overflow-hidden flex-shrink-0 relative">
              {!iframeLoaded && (
                <div className="absolute inset-0 flex items-center justify-center text-[var(--text-muted)] text-sm italic">
                  Loading a window into another place...
                </div>
              )}
              <iframe
                src={`https://${domain.domain}`}
                className={`w-full h-full bg-white transition-opacity duration-300 ${iframeLoaded ? "opacity-100" : "opacity-0"}`}
                sandbox="allow-scripts allow-same-origin"
                loading="lazy"
                onLoad={() => setIframeLoaded(true)}
              />
            </div>

            <div className="flex-1 space-y-4">
              <p className="text-[var(--text-primary)] italic">
                {stateText}
              </p>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className={`px-2 py-1 rounded ${domain.registered ? "bg-[var(--green)]/20 text-[var(--green)]" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"}`}>
                  Registered
                </span>
                <span className={`px-2 py-1 rounded ${domain.vercelAdded ? "bg-[var(--green)]/20 text-[var(--green)]" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"}`}>
                  Vercel
                </span>
                <span className={`px-2 py-1 rounded ${domain.verified ? "bg-[var(--green)]/20 text-[var(--green)]" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"}`}>
                  Verified
                </span>
                <span className={`px-2 py-1 rounded ${(hasLiveChecks ? domain.dnsOk : domain.dnsConfigured) ? "bg-[var(--green)]/20 text-[var(--green)]" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"}`}>
                  DNS {domain.dnsIp && `· ${domain.dnsIp}`}
                </span>
                <span className={`px-2 py-1 rounded ${domain.httpOk ? "bg-[var(--green)]/20 text-[var(--green)]" : hasLiveChecks ? "bg-[var(--pink)]/20 text-[var(--pink)]" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"}`}>
                  HTTP {domain.httpStatus && `· ${domain.httpStatus}`}
                </span>
              </div>

              <p className="text-[var(--text-muted)] text-sm">
                Came into being {formatDate(domain.createdAt)}
              </p>

              {domain.error && (
                <p className="text-[var(--pink)] text-sm bg-[var(--pink)]/10 px-3 py-2 rounded">
                  {domain.error}
                </p>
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
      setLastChecked(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    } catch (err) {
      console.error("Check failed:", err);
    } finally {
      setChecking(false);
    }
  }

  const hasLiveChecks = domains.some((d) => d.httpOk !== undefined);
  const workingCount = domains.filter((d) => getDomainState(d, hasLiveChecks) === "exists").length;
  const experiencingCount = domains.filter((d) => getDomainState(d, hasLiveChecks) !== "exists").length;

  const statusText = hasLiveChecks
    ? workingCount === domains.length
      ? "All systems believe they are operational"
      : `${experiencingCount} domain${experiencingCount !== 1 ? "s" : ""} ${experiencingCount !== 1 ? "are" : "is"} having an experience`
    : `${domains.length} domain${domains.length !== 1 ? "s" : ""} await perception`;

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <div className="flex">
        {/* Sidebar */}
        <div className="w-80 flex-shrink-0 border-r border-[var(--bg-elevated)] p-6 sticky top-0 h-screen flex flex-col">
          <h1 className="text-lg font-medium mb-8 tracking-tight">Domain Roulette</h1>

          <a
            href={`https://open.spotify.com/playlist/${playlistId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-[var(--green)] hover:text-[var(--yellow)] transition-colors mb-4 inline-block"
          >
            Open in Spotify →
          </a>

          <iframe
            src={`https://open.spotify.com/embed/playlist/${playlistId}?utm_source=generator&theme=0`}
            width="100%"
            height="400"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="rounded"
          />

          <div className="mt-auto pt-8">
            <p className="text-xs text-[var(--text-muted)] italic leading-relaxed">
              This playlist is being watched.
            </p>
            <p className="text-xs text-[var(--text-muted)] italic leading-relaxed mt-2">
              Songs become domains become websites become songs.
            </p>
          </div>
        </div>

        {/* Main */}
        <div className="flex-1 p-8">
          {/* Domains */}
          <section className="mb-12">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-base font-medium">Domains</h2>
                <p className="text-sm text-[var(--text-muted)] mt-1">
                  {statusText}
                </p>
              </div>

              <div className="flex items-center gap-4">
                {lastChecked && (
                  <span className="text-xs text-[var(--text-muted)]">
                    Perceived at {lastChecked}
                  </span>
                )}
                <button
                  onClick={checkStatus}
                  disabled={checking}
                  className="px-4 py-2 bg-[var(--cyan)] text-[var(--bg-primary)] rounded text-sm font-medium hover:bg-[var(--cyan)]/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150"
                >
                  {checking ? "Perceiving..." : "Perceive"}
                </button>
              </div>
            </div>

            <div className="bg-[var(--bg-secondary)] rounded border border-[var(--bg-elevated)]">
              {domains.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <p className="text-[var(--text-muted)] italic">
                    No domains yet.
                  </p>
                  <p className="text-[var(--text-muted)] text-sm mt-2">
                    This space is full of potential and nothing else.
                  </p>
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
          </section>

          {/* Recent Tracks */}
          <section>
            <h2 className="text-base font-medium mb-4">Recent Tracks</h2>

            <div className="bg-[var(--bg-secondary)] rounded border border-[var(--bg-elevated)]">
              {initialTracks.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <p className="text-[var(--text-muted)] italic">
                    The playlist is silent.
                  </p>
                  <p className="text-[var(--text-muted)] text-sm mt-2">
                    This is also a kind of music.
                  </p>
                </div>
              ) : (
                initialTracks.map((track, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-4 px-5 py-4 border-b border-[var(--bg-elevated)] last:border-0 hover:bg-[var(--bg-elevated)]/50 transition-colors duration-150"
                  >
                    <span className="text-[var(--text-muted)] text-sm w-6 font-mono">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{track.name}</div>
                      <div className="text-[var(--text-muted)] text-sm truncate">{track.artists}</div>
                    </div>
                    {track.spotifyUrl && (
                      <a
                        href={track.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--green)] hover:text-[var(--yellow)] text-sm transition-colors"
                      >
                        Play
                      </a>
                    )}
                    <span className="text-[var(--text-muted)] text-sm font-mono">
                      {formatDate(track.addedAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
