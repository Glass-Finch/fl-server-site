"use client";

interface StatusBadgeProps {
  status: "live" | "propagating" | "registered" | "pending" | "failed" | "error";
  label?: string;
  pulse?: boolean;
}

const statusConfig = {
  live: {
    color: "var(--status-live)",
    bgColor: "rgba(74, 222, 128, 0.15)",
    defaultLabel: "Live",
  },
  propagating: {
    color: "var(--status-propagating)",
    bgColor: "rgba(245, 158, 11, 0.15)",
    defaultLabel: "Propagating",
  },
  registered: {
    color: "var(--status-live)",
    bgColor: "rgba(74, 222, 128, 0.15)",
    defaultLabel: "Registered",
  },
  pending: {
    color: "var(--status-pending)",
    bgColor: "rgba(115, 115, 115, 0.15)",
    defaultLabel: "Pending",
  },
  failed: {
    color: "var(--status-failed)",
    bgColor: "rgba(239, 68, 68, 0.15)",
    defaultLabel: "Failed",
  },
  error: {
    color: "var(--status-failed)",
    bgColor: "rgba(239, 68, 68, 0.15)",
    defaultLabel: "Error",
  },
};

export default function StatusBadge({ status, label, pulse = false }: StatusBadgeProps) {
  const config = statusConfig[status];
  const displayLabel = label || config.defaultLabel;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium ${pulse ? "animate-pulse" : ""}`}
      style={{
        color: config.color,
        backgroundColor: config.bgColor,
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{
          backgroundColor: config.color,
          animation: pulse ? "status-pulse 2s ease-in-out infinite" : undefined,
        }}
      />
      {displayLabel}
    </span>
  );
}
