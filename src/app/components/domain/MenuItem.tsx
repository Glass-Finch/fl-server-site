/**
 * MenuItem
 *
 * Reusable menu item component for dropdown action menus.
 * Used by DomainActionsMenu for domain table actions.
 */

// Icon paths for menu items
export type IconName = "check" | "x" | "redirect" | "dns" | "refresh" | "trash";

export const ICON_PATHS: Record<IconName, string> = {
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

export interface MenuItemProps {
  label: string;
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  hint?: string;
}

export default function MenuItem({ label, icon, onClick, disabled, danger, hint }: MenuItemProps) {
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
