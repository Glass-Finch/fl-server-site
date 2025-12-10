"use client";

import { useState } from "react";

interface Track {
  name: string;
  artists: string;
  addedAt: string;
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
  });

  const hasLiveChecks = domain.dnsOk !== undefined;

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

      <div className="flex flex-wrap gap-3">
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

      {domain.error && (
        <p className="mt-3 text-sm text-red-400 bg-red-950 p-2 rounded">
          {domain.error}
        </p>
      )}
    </div>
  );
}

export default function Dashboard({ initialTracks, initialDomains }: Props) {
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

  const summary = {
    total: domains.length,
    active: domains.filter((d) => d.verified && d.dnsConfigured && !d.disabled).length,
    pending: domains.filter((d) => !d.verified || !d.dnsConfigured).length,
    disabled: domains.filter((d) => d.disabled).length,
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold mb-8">Domain Roulette</h1>

        {/* Recent Tracks */}
        <section className="mb-10">
          <h2 className="text-xl font-semibold mb-4 text-gray-300">
            Recent Playlist Tracks
          </h2>
          <div className="bg-gray-900 rounded-lg border border-gray-700">
            {tracks.map((track, i) => (
              <div
                key={i}
                className="px-4 py-3 border-b border-gray-800 last:border-0"
              >
                <span className="text-gray-500 mr-3">{i + 1}.</span>
                <span className="font-medium">{track.name}</span>
                <span className="text-gray-500"> — {track.artists}</span>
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
                ({summary.active} active, {summary.pending} pending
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
