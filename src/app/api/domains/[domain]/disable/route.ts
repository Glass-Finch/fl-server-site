/**
 * Domain Disable/Enable API
 *
 * POST /api/domains/[domain]/disable
 * Body: { disabled: boolean }
 *
 * Disables or enables a domain. Disabled domains return 404.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  disableDomain,
  enableDomain,
  insertLog,
} from "@/lib/supabase";
import { isAuthorized } from "@/lib/auth";
import { normalizeDomainParam } from "@/lib/route-utils";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

interface DisableRequest {
  disabled: boolean;
}

export interface DisableResponse {
  success: boolean;
  domain?: string;
  disabled?: boolean;
  error?: string;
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
    const { domain: rawDomain } = await params;
    const domain = normalizeDomainParam(rawDomain);

    /* v8 ignore if -- @preserve Tested in route-utils.test.ts */
    if (!domain) {
      return NextResponse.json(
        { error: "Missing domain parameter" },
        { status: 400 }
      );
    }

    // Parse request body
    let body: DisableRequest;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }
    const { disabled } = body;

    if (typeof disabled !== "boolean") {
      return NextResponse.json(
        { error: "Missing or invalid 'disabled' parameter (must be boolean)" },
        { status: 400 }
      );
    }

    const action = disabled ? "disable" : "enable";
    await insertLog("info", `${action} requested: ${domain}`, { domain, disabled });

    // Call shared function
    const result = disabled
      ? await disableDomain(domain)
      : await enableDomain(domain);

    if (!result.success) {
      await insertLog("error", `Failed to ${action} ${domain}: ${result.error}`, {
        domain,
        error: result.error,
      });
      return NextResponse.json<DisableResponse>({
        success: false,
        error: result.error,
      });
    }

    await insertLog("success", `Domain ${action}d: ${domain}`, {
      domain,
      disabled: result.domain?.disabled,
    });

    return NextResponse.json<DisableResponse>({
      success: true,
      domain,
      disabled: result.domain?.disabled,
    });
  } catch (error) {
    console.error("Disable/enable error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Disable/enable failed: ${message}`, { error: message });
    return NextResponse.json<DisableResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
