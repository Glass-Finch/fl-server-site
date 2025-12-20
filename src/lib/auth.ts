/**
 * Authentication Utilities
 *
 * Shared authentication logic for API routes.
 */

import { NextRequest } from "next/server";

/**
 * Check if a request is authorized via SYNC_SECRET Bearer token.
 *
 * @param request - The incoming Next.js request
 * @returns true if authorized, false otherwise
 */
export function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get("authorization");
  const syncSecret = process.env.SYNC_SECRET;

  if (!syncSecret) {
    console.warn("SYNC_SECRET not configured");
    return false;
  }

  return authHeader === `Bearer ${syncSecret}`;
}
