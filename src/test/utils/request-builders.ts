/**
 * Request Builder Utilities
 *
 * Helpers to create NextRequest objects for route testing.
 */

import { NextRequest } from "next/server";

const DEFAULT_AUTH_HEADER = "Bearer test-secret";

interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  authorized?: boolean;
}

/**
 * Create a NextRequest with optional body and auth
 */
export function createRequest<T = unknown>(
  url: string,
  options: RequestOptions & { body?: T } = {}
): NextRequest {
  const { method = "GET", headers = {}, authorized = true, body } = options;

  const requestHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...headers,
  };

  if (authorized) {
    requestHeaders["Authorization"] = DEFAULT_AUTH_HEADER;
  }

  const init = {
    method,
    headers: requestHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };

  return new NextRequest(new URL(url, "http://localhost"), init);
}

/**
 * Create a POST request with JSON body
 */
export function createPostRequest<T>(
  url: string,
  body: T,
  options: Omit<RequestOptions, "method"> = {}
): NextRequest {
  return createRequest(url, { ...options, method: "POST", body });
}

/**
 * Create a DELETE request
 */
export function createDeleteRequest(
  url: string,
  options: Omit<RequestOptions, "method"> = {}
): NextRequest {
  return createRequest(url, { ...options, method: "DELETE" });
}

// ============================================================================
// Route-Specific Builders
// ============================================================================

/**
 * Create a sync route request
 */
export function createSyncRequest(options: RequestOptions = {}): NextRequest {
  return createRequest("http://localhost/api/sync", {
    method: "POST",
    ...options,
  });
}

/**
 * Create a domain check request
 */
export function createCheckRequest(
  domain: string,
  options: RequestOptions = {}
): NextRequest {
  return createRequest(
    `http://localhost/api/domains/check?domain=${encodeURIComponent(domain)}`,
    options
  );
}

/**
 * Create a domain purchase request
 */
export function createPurchaseRequest(
  body: { domain: string; overrideBudget?: boolean },
  options: Omit<RequestOptions, "method"> = {}
): NextRequest {
  return createPostRequest("http://localhost/api/domains/purchase", body, options);
}

/**
 * Create an add-existing domain request
 */
export function createAddExistingRequest(
  body: { domain: string },
  options: Omit<RequestOptions, "method"> = {}
): NextRequest {
  return createPostRequest("http://localhost/api/domains/add-existing", body, options);
}

/**
 * Create a domain action request (disable, redirect, dns, refresh, remove)
 */
export function createDomainActionRequest(
  domain: string,
  action: "disable" | "redirect" | "dns" | "refresh" | "remove",
  options: RequestOptions & { body?: unknown } = {}
): NextRequest {
  const method = action === "remove" ? "DELETE" : action === "dns" ? "GET" : "POST";
  return createRequest(
    `http://localhost/api/domains/${encodeURIComponent(domain)}/${action}`,
    { method, ...options }
  );
}
