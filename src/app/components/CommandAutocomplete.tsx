"use client";

import { useState, useRef, useEffect, useCallback, KeyboardEvent } from "react";
import { getAutocompleteSuggestion } from "@/lib/domain-validation";

// Command type
interface Command {
  value: string;
  label: string;
  description: string;
}

// Available commands
const COMMANDS: Command[] = [
  { value: "/check", label: "/check <domain>", description: "Check availability" },
  { value: "/add", label: "/add <domain>", description: "Add existing NameSilo domain" },
  { value: "/remove", label: "/remove <domain>", description: "Remove domain from system" },
  { value: "/refresh", label: "/refresh <domain>", description: "Refresh domain status" },
  { value: "/help", label: "/help", description: "Show available commands" },
];

// Command aliases - short forms expand to full commands
const COMMAND_ALIASES: Record<string, string> = {
  "/c": "/check",
  "/a": "/add",
  "/rm": "/remove",
  "/r": "/refresh",
  "/h": "/help",
  "/?": "/help",
};

// localStorage key for recent searches
const RECENT_SEARCHES_KEY = "audio-queendom-recent-commands";
const MAX_RECENT_SEARCHES = 10;

// Get recent searches from localStorage
function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(RECENT_SEARCHES_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Save a search to recent searches (normalized to lowercase for deduplication)
function saveRecentSearch(query: string): void {
  if (typeof window === "undefined" || !query.trim()) return;
  try {
    const normalized = query.trim().toLowerCase();
    const recent = getRecentSearches().filter((s) => s.toLowerCase() !== normalized);
    recent.unshift(normalized);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recent.slice(0, MAX_RECENT_SEARCHES)));
  } catch {
    // Ignore localStorage errors (quota exceeded, private browsing, etc.)
  }
}

// Get command matches including alias expansion
function getMatchingCommands(query: string): Command[] {
  if (!query) return COMMANDS;

  const lowerQuery = query.toLowerCase();

  // Check if query is an alias
  const aliasTarget = COMMAND_ALIASES[lowerQuery];
  if (aliasTarget) {
    return COMMANDS.filter((cmd) => cmd.value === aliasTarget);
  }

  // Check if any alias starts with the query
  const matchingAliases = Object.entries(COMMAND_ALIASES)
    .filter(([alias]) => alias.startsWith(lowerQuery))
    .map(([, target]) => target);

  const matchedCommands = new Set<string>();
  const results: Command[] = [];

  // Add commands that match the query directly
  for (const cmd of COMMANDS) {
    if (
      cmd.value.toLowerCase().includes(lowerQuery) ||
      cmd.label.toLowerCase().includes(lowerQuery)
    ) {
      if (!matchedCommands.has(cmd.value)) {
        matchedCommands.add(cmd.value);
        results.push(cmd);
      }
    }
  }

  // Add commands matched via aliases
  for (const target of matchingAliases) {
    if (!matchedCommands.has(target)) {
      const cmd = COMMANDS.find((c) => c.value === target);
      if (cmd) {
        matchedCommands.add(target);
        results.push(cmd);
      }
    }
  }

  return results;
}

interface Suggestion {
  type: "command" | "domain" | "recent";
  value: string;
  label: string;
  description?: string;
}

interface CommandAutocompleteProps {
  onSubmit: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  domains?: Array<{ domain: string }>;
}

export default function CommandAutocomplete({
  onSubmit,
  placeholder = "domain.online or /help",
  disabled = false,
  domains = [],
}: CommandAutocompleteProps) {
  const [inputValue, setInputValue] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Get inline ghost text suggestion for TLD completion
  const ghostText = getAutocompleteSuggestion(inputValue);
  const ghostSuffix =
    ghostText && !inputValue.startsWith("/") ? ghostText.slice(inputValue.length) : null;

  // Build suggestions based on input
  const getSuggestions = useCallback((): Suggestion[] => {
    const suggestions: Suggestion[] = [];
    const query = inputValue.trim().toLowerCase();

    // Commands (when typing / or empty)
    if (query.startsWith("/") || query === "") {
      const commands = getMatchingCommands(query);
      for (const cmd of commands.slice(0, 5)) {
        suggestions.push({
          type: "command",
          value: cmd.value,
          label: cmd.label,
          description: cmd.description,
        });
      }
    }

    // Domains (when not typing a command)
    if (query && !query.startsWith("/") && domains.length > 0) {
      const matchingDomains = domains
        .filter((d) => d.domain.toLowerCase().includes(query))
        .slice(0, 3);
      for (const d of matchingDomains) {
        suggestions.push({
          type: "domain",
          value: d.domain,
          label: d.domain,
        });
      }
    }

    // Recent searches in zero state (after commands)
    if (query === "") {
      const recent = getRecentSearches().slice(0, 3);
      for (const r of recent) {
        if (!suggestions.some((s) => s.value === r)) {
          suggestions.push({
            type: "recent",
            value: r,
            label: r,
          });
        }
      }
    }

    return suggestions;
  }, [inputValue, domains]);

  const suggestions = getSuggestions();

  // Reset selected index when suggestions change
  useEffect(() => {
    setSelectedIndex(0);
  }, [inputValue]);

  // Handle keyboard navigation
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab" && ghostSuffix) {
      e.preventDefault();
      setInputValue(inputValue + ghostSuffix);
      return;
    }

    if (!showDropdown || suggestions.length === 0) {
      if (e.key === "Enter") {
        e.preventDefault();
        handleSubmit();
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % suggestions.length);
        break;
      case "ArrowUp":
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        break;
      case "Enter":
        e.preventDefault();
        if (suggestions[selectedIndex]) {
          selectSuggestion(suggestions[selectedIndex]);
        } else {
          handleSubmit();
        }
        break;
      case "Escape":
        e.preventDefault();
        setShowDropdown(false);
        break;
    }
  };

  const selectSuggestion = (suggestion: Suggestion) => {
    if (suggestion.type === "command" && suggestion.value !== "/help") {
      // For commands that need args, set value and keep focus
      setInputValue(suggestion.value + " ");
      setShowDropdown(false);
      inputRef.current?.focus();
    } else {
      // Submit immediately for /help or domains
      saveRecentSearch(suggestion.value);
      onSubmit(suggestion.value);
      setInputValue("");
      setShowDropdown(false);
    }
  };

  const handleSubmit = () => {
    const value = inputValue.trim();
    if (value) {
      saveRecentSearch(value);
      onSubmit(value);
      setInputValue("");
    }
    setShowDropdown(false);
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(e.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative flex-1">
      {/* Native input - same styling as original */}
      <input
        ref={inputRef}
        type="text"
        value={inputValue}
        onChange={(e) => {
          setInputValue(e.target.value);
          setShowDropdown(true);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => setShowDropdown(true)}
        disabled={disabled}
        placeholder={placeholder}
        className="w-full bg-transparent border-none outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/50"
        autoComplete="off"
        spellCheck={false}
        aria-label="Command input"
        aria-expanded={showDropdown && suggestions.length > 0}
        aria-controls="autocomplete-listbox"
        aria-autocomplete="list"
        role="combobox"
        data-testid="command-input"
      />

      {/* Inline ghost text for TLD completion */}
      {ghostSuffix && (
        <span
          className="absolute left-0 top-0 pointer-events-none text-[var(--text-muted)]/30"
          style={{ paddingLeft: `${inputValue.length}ch` }}
          data-testid="ghost-text"
          aria-hidden="true"
        >
          {ghostSuffix}
        </span>
      )}

      {/* Dropdown panel - positioned above input */}
      {showDropdown && suggestions.length > 0 && (
        <div
          ref={dropdownRef}
          id="autocomplete-listbox"
          role="listbox"
          aria-label="Suggestions"
          className="absolute left-0 right-0 bottom-full mb-1 bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded shadow-lg z-50 max-h-48 overflow-y-auto"
          data-testid="suggestion-dropdown"
        >
          {suggestions.map((suggestion, index) => (
            <div
              key={`${suggestion.type}-${suggestion.value}`}
              role="option"
              aria-selected={index === selectedIndex}
              className={`px-3 py-1.5 cursor-pointer flex items-center gap-2 ${
                index === selectedIndex
                  ? "bg-[var(--copper-glow)]"
                  : "hover:bg-[var(--bg-row-hover)]"
              }`}
              onClick={() => selectSuggestion(suggestion)}
              onMouseEnter={() => setSelectedIndex(index)}
              data-testid="suggestion-item"
            >
              {/* Icon based on type */}
              <span className="text-[var(--copper)] w-4 flex-shrink-0">
                {suggestion.type === "command" && (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                    <path d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z" />
                  </svg>
                )}
                {suggestion.type === "domain" && (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93z" />
                  </svg>
                )}
                {suggestion.type === "recent" && (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                    <path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18z" />
                  </svg>
                )}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-[var(--text-primary)] truncate" title={suggestion.label}>
                  {suggestion.label}
                </div>
                {suggestion.description && (
                  <div className="text-[var(--text-muted)] text-[10px]">
                    {suggestion.description}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
