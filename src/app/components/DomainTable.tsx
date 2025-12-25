"use client";

import StatusBadge from "./StatusBadge";
import DomainActionsMenu from "./DomainActionsMenu";

interface Domain {
  domain: string;
  trackName: string;
  costUsd: number;
  createdAt: string;
  registrar: "namesilo" | "namecheap";
  registered: boolean;
  vercelAdded: boolean;
  verified: boolean;
  dnsConfigured: boolean;
  disabled: boolean;
  redirectTo?: string | null;
  error: string | null;
  dnsOk?: boolean;
  dnsIp?: string;
  httpOk?: boolean;
  httpStatus?: number;
}

function getRegistrarName(registrar: "namesilo" | "namecheap"): string {
  return registrar === "namesilo" ? "NameSilo" : "Namecheap";
}

interface DomainTableProps {
  domains: Domain[];
  authToken?: string;
  onViewLive?: (domain: string) => void;
  onActionComplete?: () => void;
}

function getRegistrarStatus(domain: Domain): "registered" | "propagating" | "pending" | "failed" {
  if (domain.error) return "failed";
  if (domain.registered && domain.dnsConfigured) return "registered";
  if (domain.registered) return "propagating";
  return "pending";
}

function getVercelStatus(domain: Domain): "live" | "propagating" | "pending" | "error" {
  if (domain.error && !domain.verified) return "error";
  if (domain.httpOk) return "live";
  if (domain.verified && domain.dnsConfigured) return "live";
  if (domain.vercelAdded) return "propagating";
  return "pending";
}

export default function DomainTable({
  domains,
  authToken,
  onViewLive,
  onActionComplete,
}: DomainTableProps) {
  if (domains.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[var(--bg-panel)]">
        <div className="text-center py-12 px-6">
          <p className="text-[var(--text-muted)] text-sm italic mb-2">
            The void awaits its first domain
          </p>
          <p className="text-[var(--text-muted)] text-xs opacity-60">
            Add a song to the playlist to begin the ritual
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-hidden bg-[var(--bg-panel)]">
      <div className="overflow-x-auto overflow-y-auto h-full">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-[var(--copper-border)] bg-[var(--bg-panel)]">
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Track Title
              </th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Generated Domain
              </th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Registrar
              </th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Status
              </th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Vercel
              </th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {domains.map((domain, index) => {
              const registrarStatus = getRegistrarStatus(domain);
              const vercelStatus = getVercelStatus(domain);
              const isLive = vercelStatus === "live";

              return (
                <tr
                  key={domain.domain}
                  className={`border-b border-[var(--copper-border)]/30 hover:bg-[var(--bg-row-hover)] transition-colors duration-100 ${
                    index % 2 === 0 ? "bg-transparent" : "bg-[var(--bg-panel)]/30"
                  }`}
                >
                  {/* Track Title */}
                  <td className="px-3 py-2">
                    <span
                      className="text-[var(--text-primary)] truncate block max-w-[160px]"
                      title={domain.trackName}
                    >
                      {domain.trackName}
                    </span>
                  </td>

                  {/* Generated Domain */}
                  <td className="px-3 py-2">
                    <a
                      href={`https://${domain.domain}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[var(--copper-light)] hover:text-[var(--copper)] hover:underline transition-colors truncate block max-w-[140px]"
                      title={domain.domain}
                    >
                      {domain.domain}
                    </a>
                  </td>

                  {/* Registrar */}
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        domain.registrar === "namecheap"
                          ? "bg-orange-900/30 text-orange-300"
                          : "bg-blue-900/30 text-blue-300"
                      }`}
                    >
                      {getRegistrarName(domain.registrar)}
                    </span>
                  </td>

                  {/* Registrar Status */}
                  <td className="px-3 py-2">
                    <StatusBadge
                      status={registrarStatus}
                      pulse={registrarStatus === "propagating"}
                    />
                  </td>

                  {/* Vercel Deployment */}
                  <td className="px-3 py-2">
                    <StatusBadge status={vercelStatus} pulse={vercelStatus === "propagating"} />
                  </td>

                  {/* Actions */}
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {isLive && (
                        <a
                          href={`https://${domain.domain}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--copper-light)] hover:text-[var(--copper)] transition-colors"
                          onClick={() => onViewLive?.(domain.domain)}
                        >
                          View Live
                          <svg
                            className="w-3 h-3"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                            />
                          </svg>
                        </a>
                      )}
                      <DomainActionsMenu
                        domain={domain.domain}
                        disabled={domain.disabled}
                        redirectUrl={domain.redirectTo ?? null}
                        authToken={authToken || ""}
                        onActionComplete={onActionComplete}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
