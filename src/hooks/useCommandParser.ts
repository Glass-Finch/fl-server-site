/**
 * useCommandParser Hook
 *
 * Parses CLI-style commands for domain management.
 * Supports: /check, /add, /remove, /refresh, /help
 *
 * Usage:
 *   const { parseCommand, executeCommand, isExecuting } = useCommandParser({ onLog, authToken });
 */

"use client";

import { useState, useCallback } from "react";
import { validateDomain } from "@/lib/domain-validation";
import type { DomainCheckResponse } from "@/app/api/domains/check/route";
import type { PurchaseResponse } from "@/app/api/domains/purchase/route";
import type { AddExistingResponse } from "@/app/api/domains/add-existing/route";
import type { RemoveResponse } from "@/app/api/domains/[domain]/remove/route";
import type { RefreshResponse } from "@/app/api/domains/[domain]/refresh/route";

export type CommandType = "check" | "add" | "remove" | "refresh" | "help" | "purchase" | "unknown";

export interface ParsedCommand {
  type: CommandType;
  domain?: string;
  registrar?: "namesilo" | "namecheap";
  raw: string;
  error?: string;
}

export interface CommandResult {
  success: boolean;
  message: string;
  data?: unknown;
  followUp?: {
    type: "purchase" | "removal";
    domain: string;
    price?: number;
  };
}

export interface UseCommandParserOptions {
  onLog: (
    level: "info" | "success" | "error" | "warn",
    message: string,
    isCommand?: boolean
  ) => void;
  authToken: string;
  baseUrl?: string;
}

export interface UseCommandParserResult {
  parseCommand: (input: string) => ParsedCommand;
  executeCommand: (command: ParsedCommand) => Promise<CommandResult>;
  executePurchase: (domain: string, overrideBudget?: boolean) => Promise<CommandResult>;
  executeRemoval: (domain: string) => Promise<CommandResult>;
  isExecuting: boolean;
  lastResult: CommandResult | null;
}

const HELP_TEXT = `Available commands:
  /check <domain>              - Check domain availability and price
  /add <domain> [registrar]    - Add a domain you already own
  /remove <domain>             - Remove domain from system
  /refresh <domain>            - Force refresh DNS/Vercel status
  /help                        - Show this help message

Registrars: namesilo (default), namecheap
Example: /add mydomain.com namecheap

Tips:
  - Type domain name without TLD for .online suggestion
  - Press Tab or Enter to accept autocomplete`;

/**
 * Parse a command string into structured command
 */
export function parseCommandString(input: string): ParsedCommand {
  const raw = input.trim();

  if (!raw) {
    return { type: "unknown", raw, error: "Empty command" };
  }

  // Check for slash command prefix
  if (!raw.startsWith("/")) {
    // Treat as domain check shorthand
    const validation = validateDomain(raw);
    if (validation.valid) {
      return { type: "check", domain: validation.normalized!, raw };
    }
    return { type: "unknown", raw, error: `Invalid input: ${validation.error}` };
  }

  // Parse slash command
  const parts = raw.slice(1).split(/\s+/);
  const command = parts[0]?.toLowerCase();
  const arg: string | undefined = parts[1];

  switch (command) {
    case "check":
    case "c": {
      if (!arg) {
        return { type: "check", raw, error: "Usage: /check <domain>" };
      }
      const validation = validateDomain(arg);
      if (!validation.valid) {
        return { type: "check", raw, error: validation.error };
      }
      return { type: "check", domain: validation.normalized!, raw };
    }

    case "add":
    case "a": {
      if (!arg) {
        return { type: "add", raw, error: "Usage: /add <domain> [registrar]" };
      }
      const validation = validateDomain(arg);
      if (!validation.valid) {
        return { type: "add", raw, error: validation.error };
      }
      // Parse optional registrar (second positional argument)
      const registrarArg = parts[2]?.toLowerCase();
      let registrar: "namesilo" | "namecheap" = "namesilo";
      if (registrarArg) {
        if (registrarArg === "namecheap" || registrarArg === "nc") {
          registrar = "namecheap";
        } else if (registrarArg !== "namesilo" && registrarArg !== "ns") {
          return {
            type: "add",
            raw,
            error: `Invalid registrar: ${registrarArg}. Use 'namesilo' or 'namecheap'`,
          };
        }
      }
      return { type: "add", domain: validation.normalized!, registrar, raw };
    }

    case "remove":
    case "rm": {
      if (!arg) {
        return { type: "remove", raw, error: "Usage: /remove <domain>" };
      }
      const validation = validateDomain(arg);
      if (!validation.valid) {
        return { type: "remove", raw, error: validation.error };
      }
      return { type: "remove", domain: validation.normalized!, raw };
    }

    case "refresh":
    case "r": {
      if (!arg) {
        return { type: "refresh", raw, error: "Usage: /refresh <domain>" };
      }
      const validation = validateDomain(arg);
      if (!validation.valid) {
        return { type: "refresh", raw, error: validation.error };
      }
      return { type: "refresh", domain: validation.normalized!, raw };
    }

    case "help":
    case "h":
    case "?":
      return { type: "help", raw };

    default:
      return { type: "unknown", raw, error: `Unknown command: /${command}` };
  }
}

/**
 * Hook for parsing and executing domain commands
 */
export function useCommandParser(options: UseCommandParserOptions): UseCommandParserResult {
  const { onLog, authToken, baseUrl = "" } = options;
  const [isExecuting, setIsExecuting] = useState(false);
  const [lastResult, setLastResult] = useState<CommandResult | null>(null);

  const parseCommand = useCallback((input: string): ParsedCommand => {
    return parseCommandString(input);
  }, []);

  const executeCommand = useCallback(
    async (command: ParsedCommand): Promise<CommandResult> => {
      setIsExecuting(true);

      try {
        // Handle parse errors
        if (command.error && command.type !== "help") {
          const result: CommandResult = { success: false, message: command.error };
          setLastResult(result);
          return result;
        }

        switch (command.type) {
          case "help": {
            onLog("info", HELP_TEXT);
            const result: CommandResult = { success: true, message: "Help displayed" };
            setLastResult(result);
            return result;
          }

          case "check": {
            onLog("info", `Checking availability: ${command.domain}...`);

            const response = await fetch(
              `${baseUrl}/api/domains/check?domain=${encodeURIComponent(command.domain!)}`,
              {
                headers: { Authorization: `Bearer ${authToken}` },
              }
            );

            const data: DomainCheckResponse = await response.json();

            if (!response.ok) {
              const errorMsg = `Check failed: ${data.reason || "Unknown error"}`;
              onLog("error", errorMsg);
              const result: CommandResult = { success: false, message: errorMsg, data };
              setLastResult(result);
              return result;
            }

            if (data.alreadyManaged) {
              onLog("warn", `${data.domain} is already managed in this system`);
              const result: CommandResult = {
                success: true,
                message: "Domain already managed",
                data,
              };
              setLastResult(result);
              return result;
            }

            if (data.available) {
              const priceStr = `$${data.price?.toFixed(2)}/yr`;
              const premiumStr = data.isPremium ? " (PREMIUM)" : "";
              onLog("success", `Available: ${data.domain} - ${priceStr}${premiumStr}`);
              onLog("info", `Purchase? Type 'y' or click Purchase button`);

              const result: CommandResult = {
                success: true,
                message: `Available for ${priceStr}`,
                data,
                followUp: {
                  type: "purchase",
                  domain: data.domain,
                  price: data.price!,
                },
              };
              setLastResult(result);
              return result;
            } else {
              onLog("error", `Not available: ${data.domain} - ${data.reason}`);
              const result: CommandResult = {
                success: true,
                message: data.reason || "Not available",
                data,
              };
              setLastResult(result);
              return result;
            }
          }

          case "add": {
            const registrarName = command.registrar === "namecheap" ? "Namecheap" : "NameSilo";
            onLog("info", `Adding existing domain: ${command.domain} (${registrarName})...`);

            const response = await fetch(`${baseUrl}/api/domains/add-existing`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${authToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ domain: command.domain, registrar: command.registrar }),
            });

            const data: AddExistingResponse = await response.json();

            if (!data.success) {
              onLog("error", `Add failed: ${data.error}`);
              const result: CommandResult = { success: false, message: data.error!, data };
              setLastResult(result);
              return result;
            }

            onLog("success", `Domain added: ${data.domain} (${registrarName})`);
            onLog("info", "Vercel setup started (may take 1-60 min to verify)");
            const result: CommandResult = {
              success: true,
              message: `Added ${data.domain}`,
              data,
            };
            setLastResult(result);
            return result;
          }

          case "remove": {
            // Prompt for confirmation instead of executing immediately
            onLog("warn", `Remove ${command.domain} from Vercel and database? (y/n)`);
            onLog("info", "Domain will remain in your NameSilo account");

            const result: CommandResult = {
              success: true,
              message: `Confirm removal of ${command.domain}`,
              followUp: {
                type: "removal",
                domain: command.domain!,
              },
            };
            setLastResult(result);
            return result;
          }

          case "refresh": {
            onLog("info", `Refreshing status: ${command.domain}...`);

            const response = await fetch(
              `${baseUrl}/api/domains/${encodeURIComponent(command.domain!)}/refresh`,
              {
                method: "POST",
                headers: { Authorization: `Bearer ${authToken}` },
              }
            );

            const data: RefreshResponse = await response.json();

            if (!data.success) {
              onLog("error", `Refresh failed: ${data.error}`);
              const result: CommandResult = { success: false, message: data.error!, data };
              setLastResult(result);
              return result;
            }

            const status = data.status!;
            const statusParts = [
              status.vercelVerified ? "verified" : "unverified",
              status.aRecordCorrect
                ? "A-record OK"
                : `A-record: ${status.currentARecord || "missing"}`,
            ];
            onLog("success", `Refresh complete: ${data.domain} (${statusParts.join(", ")})`);
            const result: CommandResult = {
              success: true,
              message: `Refreshed ${data.domain}`,
              data,
            };
            setLastResult(result);
            return result;
          }

          default: {
            const errorMsg = command.error || "Unknown command. Type /help for available commands.";
            onLog("error", errorMsg);
            const result: CommandResult = { success: false, message: errorMsg };
            setLastResult(result);
            return result;
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        onLog("error", `Command failed: ${message}`);
        const result: CommandResult = { success: false, message };
        setLastResult(result);
        return result;
      } finally {
        setIsExecuting(false);
      }
    },
    [onLog, authToken, baseUrl]
  );

  const executePurchase = useCallback(
    async (domain: string, overrideBudget: boolean = false): Promise<CommandResult> => {
      setIsExecuting(true);

      try {
        onLog("info", `Purchasing: ${domain}${overrideBudget ? " (budget override)" : ""}...`);

        const response = await fetch(`${baseUrl}/api/domains/purchase`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ domain, overrideBudget }),
        });

        const data: PurchaseResponse = await response.json();

        if (!data.success) {
          onLog("error", `Purchase failed: ${data.error}`);
          const result: CommandResult = { success: false, message: data.error!, data };
          setLastResult(result);
          return result;
        }

        if (data.dryRun) {
          onLog("warn", `[DRY RUN] Would purchase: ${data.domain} for $${data.price}`);
        } else {
          onLog("success", `Purchased: ${data.domain} for $${data.price?.toFixed(2)}`);
          onLog("info", "Vercel setup started (may take 1-60 min to verify)");
        }

        const result: CommandResult = {
          success: true,
          message: `Purchased ${data.domain}`,
          data,
        };
        setLastResult(result);
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        onLog("error", `Purchase failed: ${message}`);
        const result: CommandResult = { success: false, message };
        setLastResult(result);
        return result;
      } finally {
        setIsExecuting(false);
      }
    },
    [onLog, authToken, baseUrl]
  );

  const executeRemoval = useCallback(
    async (domain: string): Promise<CommandResult> => {
      setIsExecuting(true);

      try {
        onLog("info", `Removing: ${domain}...`);

        const response = await fetch(
          `${baseUrl}/api/domains/${encodeURIComponent(domain)}/remove`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${authToken}` },
          }
        );

        const data: RemoveResponse = await response.json();

        if (!data.success) {
          onLog("error", `Remove failed: ${data.error}`);
          const result: CommandResult = { success: false, message: data.error!, data };
          setLastResult(result);
          return result;
        }

        onLog("success", `Domain removed: ${data.domain}`);
        onLog("info", "Domain remains in your registrar account");
        const result: CommandResult = {
          success: true,
          message: `Removed ${data.domain}`,
          data,
        };
        setLastResult(result);
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        onLog("error", `Remove failed: ${message}`);
        const result: CommandResult = { success: false, message };
        setLastResult(result);
        return result;
      } finally {
        setIsExecuting(false);
      }
    },
    [onLog, authToken, baseUrl]
  );

  return {
    parseCommand,
    executeCommand,
    executePurchase,
    executeRemoval,
    isExecuting,
    lastResult,
  };
}
