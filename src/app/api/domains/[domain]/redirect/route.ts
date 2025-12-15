/**
 * Domain Redirect API
 *
 * POST /api/domains/[domain]/redirect
 * Body: { redirectUrl: string | null }
 *
 * Sets or clears a redirect URL for a domain.
 * When set, domain returns 302 redirect to the URL.
 */

import { NextRequest, NextResponse } from "next/server";
import { setDomainRedirect, insertLog } from "@/lib/supabase";

interface RedirectRequest {
  redirectUrl: string | null;
}

export interface RedirectResponse {
  success: boolean;
  domain?: string;
  redirectUrl?: string | null;
  error?: string;
}

// Authenticate request
function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get("authorization");
  const syncSecret = process.env.SYNC_SECRET;

  if (!syncSecret) {
    console.warn("SYNC_SECRET not configured");
    return false;
  }

  return authHeader === `Bearer ${syncSecret}`;
}

// Validate URL format
function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
): Promise<NextResponse> {
  // Authenticate
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { domain } = await params;

    if (!domain) {
      return NextResponse.json(
        { error: "Missing domain parameter" },
        { status: 400 }
      );
    }

    // Parse request body
    const body: RedirectRequest = await request.json();
    const { redirectUrl } = body;

    // Validate redirect URL if provided
    if (redirectUrl !== null && redirectUrl !== undefined) {
      if (typeof redirectUrl !== "string") {
        return NextResponse.json(
          { error: "redirectUrl must be a string or null" },
          { status: 400 }
        );
      }

      if (!isValidUrl(redirectUrl)) {
        return NextResponse.json(
          { error: "Invalid redirect URL. Must be a valid http:// or https:// URL." },
          { status: 400 }
        );
      }
    }

    const action = redirectUrl ? `set redirect to ${redirectUrl}` : "clear redirect";
    await insertLog("info", `${action} requested: ${domain}`, { domain, redirectUrl });

    // Call shared function
    const result = await setDomainRedirect(domain, redirectUrl ?? null);

    if (!result.success) {
      await insertLog("error", `Failed to ${action} for ${domain}: ${result.error}`, {
        domain,
        error: result.error,
      });
      return NextResponse.json<RedirectResponse>({
        success: false,
        error: result.error,
      });
    }

    await insertLog("success", `Redirect ${redirectUrl ? "set" : "cleared"}: ${domain}`, {
      domain,
      redirectUrl: result.domain?.redirect_to,
    });

    return NextResponse.json<RedirectResponse>({
      success: true,
      domain,
      redirectUrl: result.domain?.redirect_to,
    });
  } catch (error) {
    console.error("Redirect error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Redirect failed: ${message}`, { error: message });
    return NextResponse.json<RedirectResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
