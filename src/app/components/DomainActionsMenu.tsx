/**
 * DomainActionsMenu
 *
 * Three-dot dropdown menu for domain table actions.
 * Actions: Disable/Enable, Set Redirect, View DNS, Refresh, Remove
 */

"use client";

import { useState, useRef, useCallback } from "react";
import { useClickOutside } from "@/hooks/useClickOutside";
import { useDomainActions } from "@/hooks/useDomainActions";
import RedirectInputSection from "./domain/RedirectInputSection";
import DnsDetailsSection from "./domain/DnsDetailsSection";
import RemoveConfirmation from "./domain/RemoveConfirmation";
import MenuItem from "./domain/MenuItem";

export interface DomainActionsMenuProps {
  domain: string;
  disabled: boolean;
  redirectUrl: string | null;
  authToken: string;
  onActionComplete?: () => void;
}

export default function DomainActionsMenu({
  domain,
  disabled,
  redirectUrl,
  authToken,
  onActionComplete,
}: DomainActionsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showRedirectInput, setShowRedirectInput] = useState(false);
  const [showConfirmRemove, setShowConfirmRemove] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const {
    isLoading,
    error,
    dnsDetails,
    showDnsDetails,
    setShowDnsDetails,
    clearError,
    handleAction,
  } = useDomainActions({ domain, authToken, onActionComplete });

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setShowRedirectInput(false);
    setShowDnsDetails(false);
    setShowConfirmRemove(false);
    clearError();
  }, [setShowDnsDetails, clearError]);

  useClickOutside(menuRef, closeMenu, isOpen);

  const executeAction = useCallback(
    async (action: Parameters<typeof handleAction>[0], payload?: string | null) => {
      const success = await handleAction(action, payload);
      if (success && action !== "dns") {
        setIsOpen(false);
        setShowRedirectInput(false);
        setShowConfirmRemove(false);
      }
    },
    [handleAction]
  );

  return (
    <div ref={menuRef} className="relative">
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

      {isOpen && (
        <div
          role="menu"
          aria-label="Domain actions menu"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              closeMenu();
              e.preventDefault();
            }
          }}
          className="absolute right-0 top-full mt-1 w-48 bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded shadow-lg z-50 overflow-hidden"
          style={{ boxShadow: "0 4px 12px rgba(0, 0, 0, 0.4)" }}
        >
          {error && (
            <div
              role="alert"
              className="px-3 py-2 text-xs text-[var(--status-failed)] bg-[var(--status-failed)]/10 border-b border-[var(--copper-border)]"
            >
              {error}
            </div>
          )}

          {showRedirectInput && (
            <RedirectInputSection
              initialValue={redirectUrl || ""}
              isLoading={isLoading}
              onSubmit={(url) => void executeAction("redirect", url)}
              onCancel={() => setShowRedirectInput(false)}
            />
          )}

          {showDnsDetails && dnsDetails && (
            <DnsDetailsSection details={dnsDetails} onClose={() => setShowDnsDetails(false)} />
          )}

          {showConfirmRemove && (
            <RemoveConfirmation
              domain={domain}
              isLoading={isLoading}
              onConfirm={() => void executeAction("remove")}
              onCancel={() => setShowConfirmRemove(false)}
            />
          )}

          {!showRedirectInput && !showDnsDetails && !showConfirmRemove && (
            <>
              <MenuItem
                label={disabled ? "Enable" : "Disable"}
                icon={disabled ? "check" : "x"}
                onClick={() => void executeAction(disabled ? "enable" : "disable")}
                disabled={isLoading}
              />
              <MenuItem
                label={redirectUrl ? "Change Redirect" : "Set Redirect"}
                icon="redirect"
                onClick={() => setShowRedirectInput(true)}
                disabled={isLoading}
                hint={redirectUrl ? "Currently set" : undefined}
              />
              <MenuItem
                label="View DNS"
                icon="dns"
                onClick={() => void executeAction("dns")}
                disabled={isLoading}
              />
              <MenuItem
                label="Refresh Status"
                icon="refresh"
                onClick={() => void executeAction("refresh")}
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
