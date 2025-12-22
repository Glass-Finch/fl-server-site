/**
 * RedirectInputSection Component
 *
 * Input form for setting domain redirect URL.
 * Extracted from DomainActionsMenu.tsx.
 */

"use client";

import { useState } from "react";

export interface RedirectInputSectionProps {
  initialValue: string;
  isLoading: boolean;
  onSubmit: (url: string | null) => void;
  onCancel: () => void;
}

export default function RedirectInputSection({
  initialValue,
  isLoading,
  onSubmit,
  onCancel,
}: RedirectInputSectionProps) {
  const [redirectInput, setRedirectInput] = useState(initialValue);

  return (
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
          onClick={() => onSubmit(redirectInput || null)}
          disabled={isLoading}
          className="flex-1 px-2 py-1 text-xs bg-[var(--copper)]/20 text-[var(--copper)] rounded hover:bg-[var(--copper)]/30 disabled:opacity-50"
        >
          {redirectInput ? "Set" : "Clear"}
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
