/**
 * CommandLogPanel
 *
 * CLI-style log panel with command input and action buttons.
 * Displays real-time logs and accepts domain management commands.
 *
 * Commands: /check, /add, /remove, /refresh, /help
 */

"use client";

import { useRef, useEffect, useState, useCallback, KeyboardEvent } from "react";
import { useSyncLogs, LogEntry, LogLevel } from "@/hooks/useSyncLogs";
import { useCommandParser, CommandResult } from "@/hooks/useCommandParser";
import { getAutocompleteSuggestion } from "@/lib/domain-validation";
import { UI_COMMAND_DELAY_MS, MAX_LOG_ENTRIES, INITIAL_LOG_FETCH, CONFIRMATION_TIMEOUT_MS } from "@/lib/constants";
import { levelColors, levelPrefixes } from "@/lib/log-styles";

interface CommandLogPanelProps {
  authToken: string;
  maxHeight?: string;
}

export default function CommandLogPanel({
  authToken,
  maxHeight = "200px",
}: CommandLogPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [inputValue, setInputValue] = useState("");
  const [pendingPurchase, setPendingPurchase] = useState<{
    domain: string;
    price: number;
  } | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{
    domain: string;
  } | null>(null);

  // Use the sync logs hook
  const { logs, isConnected, isLoading, addLocalLog } = useSyncLogs(MAX_LOG_ENTRIES, INITIAL_LOG_FETCH);

  // Command parser
  const { parseCommand, executeCommand, executePurchase, executeRemoval, isExecuting } =
    useCommandParser({
      onLog: addLocalLog,
      authToken,
    });

  // Get autocomplete suggestion
  const autocompleteSuggestion = getAutocompleteSuggestion(inputValue);

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  // Auto-cancel pending confirmations after timeout (Issue #114)
  useEffect(() => {
    if (!pendingPurchase && !pendingRemoval) return;

    const timeout = setTimeout(() => {
      if (pendingPurchase) {
        setPendingPurchase(null);
        addLocalLog("info", "Purchase cancelled (timeout after 60s)");
      }
      if (pendingRemoval) {
        setPendingRemoval(null);
        addLocalLog("info", "Removal cancelled (timeout after 60s)");
      }
    }, CONFIRMATION_TIMEOUT_MS);

    return () => clearTimeout(timeout);
  }, [pendingPurchase, pendingRemoval, addLocalLog]);

  // Handle command execution
  const handleExecuteCommand = useCallback(
    async (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) return;

      // Check for purchase confirmation
      if (pendingPurchase && (trimmed === "y" || trimmed === "yes")) {
        addLocalLog("info", `> ${trimmed}`, true);
        setInputValue("");
        const domain = pendingPurchase.domain;
        setPendingPurchase(null); // Clear before async to prevent timeout race
        const result = await executePurchase(domain);
        return result;
      }

      if (pendingPurchase && (trimmed === "n" || trimmed === "no")) {
        addLocalLog("info", `> ${trimmed}`, true);
        addLocalLog("info", "Purchase cancelled");
        setPendingPurchase(null);
        setInputValue("");
        return;
      }

      // Check for removal confirmation
      if (pendingRemoval && (trimmed === "y" || trimmed === "yes")) {
        addLocalLog("info", `> ${trimmed}`, true);
        setInputValue("");
        const domain = pendingRemoval.domain;
        setPendingRemoval(null); // Clear before async to prevent timeout race
        const result = await executeRemoval(domain);
        return result;
      }

      if (pendingRemoval && (trimmed === "n" || trimmed === "no")) {
        addLocalLog("info", `> ${trimmed}`, true);
        addLocalLog("info", "Removal cancelled");
        setPendingRemoval(null);
        setInputValue("");
        return;
      }

      // Cancel pending actions if new command
      if (pendingPurchase) {
        setPendingPurchase(null);
      }
      if (pendingRemoval) {
        setPendingRemoval(null);
      }

      // Log the command
      addLocalLog("info", `> ${trimmed}`, true);
      setInputValue("");

      // Parse and execute
      const parsed = parseCommand(trimmed);
      const result = await executeCommand(parsed);

      // Check for purchase follow-up
      if (result.followUp?.type === "purchase") {
        setPendingPurchase({
          domain: result.followUp.domain,
          price: result.followUp.price!,
        });
      }

      // Check for removal follow-up
      if (result.followUp?.type === "removal") {
        setPendingRemoval({
          domain: result.followUp.domain,
        });
      }

      return result;
    },
    [parseCommand, executeCommand, executePurchase, executeRemoval, addLocalLog, pendingPurchase, pendingRemoval]
  );

  // Handle key press
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !isExecuting) {
      handleExecuteCommand(inputValue);
    } else if (e.key === "Tab" && autocompleteSuggestion) {
      e.preventDefault();
      setInputValue(inputValue + autocompleteSuggestion);
    } else if (e.key === "Escape") {
      if (pendingPurchase) {
        setPendingPurchase(null);
        addLocalLog("info", "Purchase cancelled");
      }
      if (pendingRemoval) {
        setPendingRemoval(null);
        addLocalLog("info", "Removal cancelled");
      }
      setInputValue("");
    }
  };

  // DRY helper for command button handlers
  const createCommandHandler = useCallback(
    (command: string, emptyMessage: string) => () => {
      if (inputValue.trim()) {
        const domain = inputValue.trim();
        setInputValue(`/${command} ${domain}`);
        setTimeout(() => handleExecuteCommand(`/${command} ${domain}`), UI_COMMAND_DELAY_MS);
      } else {
        inputRef.current?.focus();
        addLocalLog("info", emptyMessage);
      }
    },
    [inputValue, handleExecuteCommand, addLocalLog]
  );

  // Action button handlers
  const handleCheckClick = createCommandHandler("check", "Enter a domain name to check availability");
  const handleAddClick = createCommandHandler("add", "Enter a domain name to add from NameSilo");
  const handleRemoveClick = createCommandHandler("remove", "Enter a domain name to remove");

  const handleHelpClick = () => {
    handleExecuteCommand("/help");
  };

  const handlePurchaseClick = () => {
    if (pendingPurchase) {
      handleExecuteCommand("y");
    }
  };

  const handleRemovalConfirmClick = () => {
    if (pendingRemoval) {
      handleExecuteCommand("y");
    }
  };

  return (
    <div
      className="bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded-sm overflow-hidden flex"
      style={{
        boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.3)",
      }}
    >
      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--copper-border)] bg-[var(--bg-elevated)]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
              LOG:
            </span>
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                backgroundColor: isConnected
                  ? "var(--status-live)"
                  : "var(--status-failed)",
                animation: isConnected
                  ? "status-pulse 2s ease-in-out infinite"
                  : "none",
              }}
              title={isConnected ? "Connected to realtime" : "Disconnected"}
            />
          </div>
          <span className="text-xs font-mono text-[var(--copper)]">
            {logs.length} entries
          </span>
        </div>

        {/* Log content */}
        <div
          ref={scrollRef}
          className="overflow-y-auto p-3 font-mono text-xs leading-relaxed flex-1"
          style={{ maxHeight }}
        >
          {isLoading ? (
            <div className="text-[var(--text-muted)] italic text-center py-4">
              Connecting to system logs...
            </div>
          ) : logs.length === 0 ? (
            <div className="text-[var(--text-muted)] italic text-center py-4">
              The silence before the first event...
            </div>
          ) : (
            logs.map((log, i) => (
              <LogLine key={log.id || i} log={log} />
            ))
          )}
        </div>

        {/* Command input */}
        <div className="border-t border-[var(--copper-border)] bg-[var(--bg-elevated)] px-3 py-2">
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="text-[var(--copper)] select-none">&gt;</span>
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isExecuting}
                placeholder={
                  pendingPurchase
                    ? `Purchase ${pendingPurchase.domain}? (y/n)`
                    : pendingRemoval
                    ? `Remove ${pendingRemoval.domain}? (y/n)`
                    : "domain.online or /help"
                }
                className="w-full bg-transparent border-none outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/50"
                autoComplete="off"
                spellCheck={false}
              />
              {/* Autocomplete suggestion */}
              {autocompleteSuggestion && (
                <span
                  className="absolute left-0 top-0 pointer-events-none text-[var(--text-muted)]/30"
                  style={{ paddingLeft: `${inputValue.length}ch` }}
                >
                  {autocompleteSuggestion}
                </span>
              )}
            </div>
            {isExecuting && (
              <span className="text-[var(--copper)] animate-pulse">...</span>
            )}
          </div>
        </div>
      </div>

      {/* Action buttons sidebar */}
      <div className="w-16 border-l border-[var(--copper-border)] bg-[var(--bg-elevated)] flex flex-col items-center py-2 gap-1">
        <ActionButton
          icon="search"
          label="CHECK"
          onClick={handleCheckClick}
          disabled={isExecuting}
          title="Check domain availability"
        />
        <ActionButton
          icon="plus"
          label="ADD"
          onClick={handleAddClick}
          disabled={isExecuting}
          title="Add existing NameSilo domain"
        />
        <ActionButton
          icon="trash"
          label="REMOVE"
          onClick={handleRemoveClick}
          disabled={isExecuting}
          title="Remove domain from system"
        />
        {pendingPurchase && (
          <ActionButton
            icon="cart"
            label="BUY"
            onClick={handlePurchaseClick}
            disabled={isExecuting}
            highlight
            title={`Purchase ${pendingPurchase.domain}`}
          />
        )}
        {pendingRemoval && (
          <ActionButton
            icon="x"
            label="DEL"
            onClick={handleRemovalConfirmClick}
            disabled={isExecuting}
            danger
            title={`Confirm removal of ${pendingRemoval.domain}`}
          />
        )}
        <div className="flex-1" />
        <ActionButton
          icon="help"
          label="HELP"
          onClick={handleHelpClick}
          disabled={isExecuting}
          title="Show available commands"
        />
      </div>
    </div>
  );
}

// Log line component for consistent rendering
function LogLine({ log }: { log: LogEntry }) {
  return (
    <div
      className={`flex gap-2 hover:bg-[var(--bg-elevated)]/30 -mx-1 px-1 rounded animate-fade-in ${
        log.isCommand ? "text-[var(--copper)]" : ""
      }`}
    >
      <span className="text-[var(--copper-dark)] flex-shrink-0 select-none">
        [{log.timestamp}]
      </span>
      <span
        style={{
          color: log.isCommand ? "var(--copper)" : levelColors[log.level],
          whiteSpace: "pre-wrap",
        }}
      >
        {levelPrefixes[log.level]}
        {log.message}
      </span>
    </div>
  );
}

// Action button component
function ActionButton({
  icon,
  label,
  onClick,
  disabled,
  highlight,
  danger,
  title,
}: {
  icon: "search" | "plus" | "help" | "cart" | "trash" | "x";
  label: string;
  onClick: () => void;
  disabled?: boolean;
  highlight?: boolean;
  danger?: boolean;
  title?: string;
}) {
  const icons: Record<string, string> = {
    search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
    plus: "M12 4v16m8-8H4",
    help: "M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
    cart: "M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z",
    trash: "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16",
    x: "M6 18L18 6M6 6l12 12",
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`flex flex-col items-center gap-0.5 p-1.5 rounded transition-colors ${
        danger
          ? "text-[var(--status-failed)] hover:bg-[var(--status-failed)]/20"
          : highlight
          ? "text-[var(--status-live)] hover:bg-[var(--status-live)]/20"
          : "text-[var(--text-muted)] hover:text-[var(--copper)] hover:bg-[var(--copper)]/10"
      } disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      <svg
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d={icons[icon]}
        />
      </svg>
      <span className="text-[8px] uppercase tracking-wider font-mono">
        {label}
      </span>
    </button>
  );
}
