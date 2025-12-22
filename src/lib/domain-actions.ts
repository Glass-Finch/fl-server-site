/**
 * Domain Action Handlers
 *
 * Extracted from DomainActionsMenu to reduce complexity.
 * Each handler is a pure async function that makes API calls.
 */

import type { ActionType, ActionResult, DnsDetails } from "@/types/domain";
import { VERCEL_IP } from "@/lib/constants";

export interface ActionParams {
  domain: string;
  authToken: string;
  payload?: string | null;
}

/**
 * Validates HTTP response and throws on non-2xx status
 */
async function validateResponse(response: Response): Promise<void> {
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status}${text ? `: ${text}` : ""}`);
  }
}

async function handleDisableEnable(params: ActionParams, disable: boolean): Promise<ActionResult> {
  const response = await fetch(`/api/domains/${encodeURIComponent(params.domain)}/disable`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.authToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ disabled: disable }),
  });
  await validateResponse(response);
  return response.json();
}

async function handleRedirect(params: ActionParams): Promise<ActionResult> {
  const response = await fetch(`/api/domains/${encodeURIComponent(params.domain)}/redirect`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.authToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ redirectUrl: params.payload }),
  });
  await validateResponse(response);
  return response.json();
}

async function handleDns(
  params: ActionParams
): Promise<ActionResult & { dnsDetails?: DnsDetails }> {
  const response = await fetch(`/api/domains/${encodeURIComponent(params.domain)}/dns`, {
    headers: { Authorization: `Bearer ${params.authToken}` },
  });
  await validateResponse(response);
  const result: ActionResult = await response.json();

  if (result.success && result.records && result.verification && result.vercel) {
    return {
      ...result,
      dnsDetails: {
        records: result.records,
        verification: result.verification,
        vercel: result.vercel,
        expectedARecord: result.expectedARecord ?? VERCEL_IP,
      },
    };
  }
  return result;
}

async function handleRefresh(params: ActionParams): Promise<ActionResult> {
  const response = await fetch(`/api/domains/${encodeURIComponent(params.domain)}/refresh`, {
    method: "POST",
    headers: { Authorization: `Bearer ${params.authToken}` },
  });
  await validateResponse(response);
  return response.json();
}

async function handleRemove(params: ActionParams): Promise<ActionResult> {
  const response = await fetch(`/api/domains/${encodeURIComponent(params.domain)}/remove`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${params.authToken}` },
  });
  await validateResponse(response);
  return response.json();
}

type ActionHandler = (params: ActionParams) => Promise<ActionResult>;

export const domainActionHandlers: Record<ActionType, ActionHandler> = {
  disable: (params) => handleDisableEnable(params, true),
  enable: (params) => handleDisableEnable(params, false),
  redirect: handleRedirect,
  dns: handleDns,
  refresh: handleRefresh,
  remove: handleRemove,
};

export async function executeDomainAction(
  action: ActionType,
  params: ActionParams
): Promise<ActionResult> {
  const handler = domainActionHandlers[action];
  return handler(params);
}
