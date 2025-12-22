/**
 * useDomainActions Hook
 *
 * Encapsulates domain action execution logic for DomainActionsMenu.
 * Handles API calls, error states, and loading states.
 */

import { useState, useCallback } from "react";
import { executeDomainAction } from "@/lib/domain-actions";
import type { ActionType, DnsDetails } from "@/types/domain";

export interface UseDomainActionsOptions {
  domain: string;
  authToken: string;
  onActionComplete?: () => void;
}

export interface UseDomainActionsReturn {
  isLoading: boolean;
  error: string | null;
  dnsDetails: DnsDetails | null;
  showDnsDetails: boolean;
  setShowDnsDetails: (show: boolean) => void;
  clearError: () => void;
  handleAction: (action: ActionType, payload?: string | null) => Promise<boolean>;
}

export function useDomainActions({
  domain,
  authToken,
  onActionComplete,
}: UseDomainActionsOptions): UseDomainActionsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dnsDetails, setDnsDetails] = useState<DnsDetails | null>(null);
  const [showDnsDetails, setShowDnsDetails] = useState(false);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const handleAction = useCallback(
    async (action: ActionType, payload?: string | null): Promise<boolean> => {
      setIsLoading(true);
      setError(null);

      try {
        const result = await executeDomainAction(action, { domain, authToken, payload });

        if (!result.success) {
          setError(result.error || "Action failed");
          return false;
        }

        // Handle DNS details display
        if (action === "dns" && "dnsDetails" in result && result.dnsDetails) {
          setDnsDetails(result.dnsDetails as DnsDetails);
          setShowDnsDetails(true);
          return true;
        }

        // Notify parent on success (except for DNS view)
        if (action !== "dns") {
          onActionComplete?.();
        }

        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [domain, authToken, onActionComplete]
  );

  return {
    isLoading,
    error,
    dnsDetails,
    showDnsDetails,
    setShowDnsDetails,
    clearError,
    handleAction,
  };
}
