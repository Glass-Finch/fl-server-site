/**
 * DnsDetailsSection Component
 *
 * Shows DNS configuration details for a domain.
 * Extracted from DomainActionsMenu.tsx.
 */

"use client";

import type { DnsDetails } from "@/types/domain";

export interface DnsDetailsSectionProps {
  details: DnsDetails;
  onClose: () => void;
}

export default function DnsDetailsSection({ details, onClose }: DnsDetailsSectionProps) {
  const aRecord = details.records?.find((r) => r.type === "A");

  return (
    <div className="p-2 border-b border-[var(--copper-border)] max-h-48 overflow-y-auto">
      <div className="text-xs font-mono space-y-2">
        <div>
          <span className="text-[var(--text-muted)]">Vercel:</span>{" "}
          <span
            className={
              details.vercel.verified
                ? "text-[var(--status-live)]"
                : "text-[var(--status-propagating)]"
            }
          >
            {details.vercel.verified ? "Verified" : "Pending"}
          </span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">A Record:</span>{" "}
          <span className="text-[var(--text-primary)]">{aRecord?.value || "Not set"}</span>
          <span className="text-[var(--text-muted)]"> (expected: {details.expectedARecord})</span>
        </div>
        {details.verification.txtHost && (
          <div>
            <span className="text-[var(--text-muted)]">TXT:</span>{" "}
            <span className="text-[var(--text-primary)] break-all">
              {details.verification.txtHost}
            </span>
          </div>
        )}
      </div>
      <button
        onClick={onClose}
        className="mt-2 w-full px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        Close
      </button>
    </div>
  );
}
