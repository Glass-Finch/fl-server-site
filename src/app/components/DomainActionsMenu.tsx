/**
 * DomainActionsMenu
 *
 * Three-dot dropdown menu for domain table actions.
 * Actions: Disable/Enable, Set Redirect, View DNS, Refresh, Remove
 */

"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { VERCEL_IP } from "@/lib/constants";

export interface DomainActionsMenuProps {
  domain: string;
  disabled: boolean;
  redirectUrl: string | null;
  authToken: string;
  onActionComplete?: () => void;
}

type ActionType = "disable" | "enable" | "redirect" | "dns" | "refresh" | "remove";

interface DnsDetails {
  records: Array<{
    type: string;
    host: string;
    value: string;
  }>;
  verification: {
    txtHost: string | null;
    txtValue: string | null;
    verified: boolean;
  };
  vercel: {
    added: boolean;
    verified: boolean;
  };
  expectedARecord: string;
}

export default function DomainActionsMenu({
  domain,
  disabled,
  redirectUrl,
  authToken,
  onActionComplete,
}: DomainActionsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showRedirectInput, setShowRedirectInput] = useState(false);
  const [redirectInput, setRedirectInput] = useState(redirectUrl || "");
  const [showDnsDetails, setShowDnsDetails] = useState(false);
  const [dnsDetails, setDnsDetails] = useState<DnsDetails | null>(null);
  const [showConfirmRemove, setShowConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setShowRedirectInput(false);
        setShowDnsDetails(false);
        setShowConfirmRemove(false);
        setError(null);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleAction = useCallback(
    async (action: ActionType, payload?: unknown) => {
      setIsLoading(true);
      setError(null);

      try {
        let response: Response;
        let result: {
          success: boolean;
          error?: string;
          records?: DnsDetails["records"];
          verification?: DnsDetails["verification"];
          vercel?: DnsDetails["vercel"];
          expectedARecord?: string;
        };

        switch (action) {
          case "disable":
          case "enable":
            response = await fetch(`/api/domains/${encodeURIComponent(domain)}/disable`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${authToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ disabled: action === "disable" }),
            });
            result = await response.json();
            break;

          case "redirect":
            response = await fetch(`/api/domains/${encodeURIComponent(domain)}/redirect`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${authToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ redirectUrl: payload }),
            });
            result = await response.json();
            break;

          case "dns":
            response = await fetch(`/api/domains/${encodeURIComponent(domain)}/dns`, {
              headers: { Authorization: `Bearer ${authToken}` },
            });
            result = await response.json();
            if (result.success && result.records && result.verification && result.vercel) {
              setDnsDetails({
                records: result.records,
                verification: result.verification,
                vercel: result.vercel,
                expectedARecord: result.expectedARecord ?? VERCEL_IP,
              });
              setShowDnsDetails(true);
            }
            break;

          case "refresh":
            response = await fetch(`/api/domains/${encodeURIComponent(domain)}/refresh`, {
              method: "POST",
              headers: { Authorization: `Bearer ${authToken}` },
            });
            result = await response.json();
            break;

          case "remove":
            response = await fetch(`/api/domains/${encodeURIComponent(domain)}/remove`, {
              method: "DELETE",
              headers: { Authorization: `Bearer ${authToken}` },
            });
            result = await response.json();
            break;

          default:
            throw new Error(`Unknown action: ${action}`);
        }

        if (!result.success && action !== "dns") {
          setError(result.error || "Action failed");
          return;
        }

        // Close menu and notify parent on success (except for DNS view)
        if (action !== "dns") {
          setIsOpen(false);
          setShowRedirectInput(false);
          setShowConfirmRemove(false);
          onActionComplete?.();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setIsLoading(false);
      }
    },
    [domain, authToken, onActionComplete]
  );

  return (
    <div ref={menuRef} className="relative">
      {/* Three-dot trigger button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && isOpen) {
            setIsOpen(false);
            e.preventDefault();
          }
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Actions for ${domain}`}
        className="p-1 text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors"
        title="Actions"
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="5" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="19" r="2" />
        </svg>
      </button>

      {/* Dropdown menu */}
      {isOpen && (
        <div
          role="menu"
          aria-label="Domain actions menu"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setIsOpen(false);
              setShowRedirectInput(false);
              setShowDnsDetails(false);
              setShowConfirmRemove(false);
              e.preventDefault();
            }
          }}
          className="absolute right-0 top-full mt-1 w-48 bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded shadow-lg z-50 overflow-hidden"
          style={{ boxShadow: "0 4px 12px rgba(0, 0, 0, 0.4)" }}
        >
          {/* Error message */}
          {error && (
            <div
              role="alert"
              className="px-3 py-2 text-xs text-[var(--status-failed)] bg-[var(--status-failed)]/10 border-b border-[var(--copper-border)]"
            >
              {error}
            </div>
          )}

          {/* Redirect input */}
          {showRedirectInput && (
            <div className="p-2 border-b border-[var(--copper-border)]">
              <input
                type="url"
                value={redirectInput}
                onChange={(e) => setRedirectInput(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-2 py-1 text-xs font-mono bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/50"
                autoFocus
              />
              <div className="flex gap-1 mt-2">
                <button
                  onClick={() => void handleAction("redirect", redirectInput || null)}
                  disabled={isLoading}
                  className="flex-1 px-2 py-1 text-xs bg-[var(--copper)]/20 text-[var(--copper)] rounded hover:bg-[var(--copper)]/30 disabled:opacity-50"
                >
                  {redirectInput ? "Set" : "Clear"}
                </button>
                <button
                  onClick={() => setShowRedirectInput(false)}
                  className="px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* DNS details view */}
          {showDnsDetails && dnsDetails && (
            <div className="p-2 border-b border-[var(--copper-border)] max-h-48 overflow-y-auto">
              <div className="text-xs font-mono space-y-2">
                <div>
                  <span className="text-[var(--text-muted)]">Vercel:</span>{" "}
                  <span
                    className={
                      dnsDetails.vercel.verified
                        ? "text-[var(--status-live)]"
                        : "text-[var(--status-propagating)]"
                    }
                  >
                    {dnsDetails.vercel.verified ? "Verified" : "Pending"}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)]">A Record:</span>{" "}
                  <span className="text-[var(--text-primary)]">
                    {dnsDetails.records?.find((r) => r.type === "A")?.value || "Not set"}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {" "}
                    (expected: {dnsDetails.expectedARecord})
                  </span>
                </div>
                {dnsDetails.verification.txtHost && (
                  <div>
                    <span className="text-[var(--text-muted)]">TXT:</span>{" "}
                    <span className="text-[var(--text-primary)] break-all">
                      {dnsDetails.verification.txtHost}
                    </span>
                  </div>
                )}
              </div>
              <button
                onClick={() => setShowDnsDetails(false)}
                className="mt-2 w-full px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Close
              </button>
            </div>
          )}

          {/* Remove confirmation */}
          {showConfirmRemove && (
            <div className="p-2 border-b border-[var(--copper-border)]">
              <p className="text-xs text-[var(--text-muted)] mb-2">
                Remove <strong className="text-[var(--text-primary)]">{domain}</strong> from system?
                <br />
                <span className="text-[var(--status-propagating)]">(Domain stays in NameSilo)</span>
              </p>
              <div className="flex gap-1">
                <button
                  onClick={() => void handleAction("remove")}
                  disabled={isLoading}
                  className="flex-1 px-2 py-1 text-xs bg-[var(--status-failed)]/20 text-[var(--status-failed)] rounded hover:bg-[var(--status-failed)]/30 disabled:opacity-50"
                >
                  Remove
                </button>
                <button
                  onClick={() => setShowConfirmRemove(false)}
                  className="px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Menu items */}
          {!showRedirectInput && !showDnsDetails && !showConfirmRemove && (
            <>
              <MenuItem
                label={disabled ? "Enable" : "Disable"}
                icon={disabled ? "check" : "x"}
                onClick={() => void handleAction(disabled ? "enable" : "disable")}
                disabled={isLoading}
              />
              <MenuItem
                label={redirectUrl ? "Change Redirect" : "Set Redirect"}
                icon="redirect"
                onClick={() => {
                  setRedirectInput(redirectUrl || "");
                  setShowRedirectInput(true);
                }}
                disabled={isLoading}
                hint={redirectUrl ? "Currently set" : undefined}
              />
              <MenuItem
                label="View DNS"
                icon="dns"
                onClick={() => void handleAction("dns")}
                disabled={isLoading}
              />
              <MenuItem
                label="Refresh Status"
                icon="refresh"
                onClick={() => void handleAction("refresh")}
                disabled={isLoading}
              />
              <div className="border-t border-[var(--copper-border)]" />
              <MenuItem
                label="Remove from System"
                icon="trash"
                onClick={() => setShowConfirmRemove(true)}
                disabled={isLoading}
                danger
              />
            </>
          )}

          {/* Loading indicator */}
          {isLoading && (
            <div className="absolute inset-0 bg-[var(--bg-elevated)]/80 flex items-center justify-center">
              <span className="text-xs text-[var(--copper)] animate-pulse">Processing...</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Icon paths for menu items
type IconName = "check" | "x" | "redirect" | "dns" | "refresh" | "trash";

const ICON_PATHS: Record<IconName, string> = {
  check: "M5 13l4 4L19 7",
  x: "M6 18L18 6M6 6l12 12",
  redirect:
    "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1",
  dns: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  refresh:
    "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15",
  trash:
    "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16",
};

// Menu item component
function MenuItem({
  label,
  icon,
  onClick,
  disabled,
  danger,
  hint,
}: {
  label: string;
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  hint?: string;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-mono text-left transition-colors disabled:opacity-50 ${
        danger
          ? "text-[var(--status-failed)] hover:bg-[var(--status-failed)]/10"
          : "text-[var(--text-primary)] hover:bg-[var(--copper)]/10 hover:text-[var(--copper)]"
      }`}
    >
      <svg
        className="w-3.5 h-3.5 flex-shrink-0"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={ICON_PATHS[icon]} />
      </svg>
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[var(--text-muted)] text-[10px]">{hint}</span>}
    </button>
  );
}
