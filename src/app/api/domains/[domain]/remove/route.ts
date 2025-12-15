/**
 * Domain Remove API
 *
 * DELETE /api/domains/[domain]/remove
 *
 * Removes a domain from the system (Supabase database).
 * Does NOT remove the domain from NameSilo - it stays in the registrar account.
 */

import { NextRequest, NextResponse } from "next/server";
import { removeDomain, insertLog } from "@/lib/supabase";
import { isAuthorized } from "@/lib/auth";

export interface RemoveResponse {
  success: boolean;
  domain?: string;
  error?: string;
}

export async function DELETE(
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

    await insertLog("info", `Remove requested: ${domain}`, { domain });

    // Call shared function
    const result = await removeDomain(domain);

    if (!result.success) {
      await insertLog("error", `Failed to remove ${domain}: ${result.error}`, {
        domain,
        error: result.error,
      });
      return NextResponse.json<RemoveResponse>({
        success: false,
        error: result.error,
      });
    }

    await insertLog("success", `Domain removed from system: ${domain}`, { domain });

    return NextResponse.json<RemoveResponse>({
      success: true,
      domain,
    });
  } catch (error) {
    console.error("Remove error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Remove failed: ${message}`, { error: message });
    return NextResponse.json<RemoveResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
