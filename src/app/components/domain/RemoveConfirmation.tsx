/**
 * RemoveConfirmation Component
 *
 * Confirmation dialog for removing a domain.
 * Extracted from DomainActionsMenu.tsx.
 */

"use client";

export interface RemoveConfirmationProps {
  domain: string;
  isLoading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function RemoveConfirmation({
  domain,
  isLoading,
  onConfirm,
  onCancel,
}: RemoveConfirmationProps) {
  return (
    <div className="p-2 border-b border-[var(--copper-border)]">
      <p className="text-xs text-[var(--text-muted)] mb-2">
        Remove <strong className="text-[var(--text-primary)]">{domain}</strong> from system?
        <br />
        <span className="text-[var(--status-propagating)]">(Domain stays in NameSilo)</span>
      </p>
      <div className="flex gap-1">
        <button
          onClick={onConfirm}
          disabled={isLoading}
          className="flex-1 px-2 py-1 text-xs bg-[var(--status-failed)]/20 text-[var(--status-failed)] rounded hover:bg-[var(--status-failed)]/30 disabled:opacity-50"
        >
          Remove
        </button>
        <button
          onClick={onCancel}
          className="px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
