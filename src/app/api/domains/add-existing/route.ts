/**
 * Add Existing Domain API
 *
 * POST /api/domains/add-existing
 * Body: { domain: string }
 *
 * Adds a domain that the user already owns on NameSilo.
 * Verifies ownership via NameSilo API before adding.
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyDomainOwnership } from "@/lib/namesilo";
import { getDomainByName, insertDomain, insertLog } from "@/lib/supabase";
import { validateDomain, parseDomainInput } from "@/lib/domain-validation";
import { addDomainToProject } from "@/lib/vercel";
import { isAuthorized } from "@/lib/auth";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

interface AddExistingRequest {
  domain: string;
}

export interface AddExistingResponse {
  success: boolean;
  domain?: string;
  error?: string;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  /* v8 ignore if -- @preserve Tested in auth.test.ts */
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Parse request body
    let body: AddExistingRequest;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }
    const { domain: domainInput } = body;

    if (!domainInput) {
      return NextResponse.json(
        { error: "Missing domain parameter" },
        { status: 400 }
      );
    }

    // Validate domain format
    const validation = validateDomain(domainInput);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      );
    }

    const domain = validation.normalized!;
    const { label, tld } = parseDomainInput(domain);

    await insertLog("info", `Adding existing domain: ${domain}`, { domain });

    // Check if already in our system
    const existing = await getDomainByName(domain);
    if (existing) {
      await insertLog("warn", `Domain already managed: ${domain}`, { domain });
      return NextResponse.json<AddExistingResponse>({
        success: false,
        error: "Domain is already managed in this system",
      });
    }

    // Verify ownership via NameSilo
    await insertLog("info", `Verifying ownership of ${domain}...`, { domain });
    const isOwned = await verifyDomainOwnership(domain);

    if (!isOwned) {
      await insertLog("error", `Domain not found in NameSilo account: ${domain}`, { domain });
      return NextResponse.json<AddExistingResponse>({
        success: false,
        error: "Domain not found in your NameSilo account",
      });
    }

    await insertLog("success", `Ownership verified: ${domain}`, { domain });

    // Insert into database (cost = 0 since already owned)
    const domainRecord = await insertDomain({
      domain,
      /* v8 ignore next 2 -- @preserve Defensive: parseDomainInput always returns values for valid domains */
      label: label || domain.split(".")[0],
      tld: tld || "online",
      cost_usd: 0, // Already owned, no purchase cost
      track_id: "", // Manual domain - no track association
      track_name: "Manual Addition",
      disabled: false,
      redirect_to: null,
      vercel_domain_added: false,
      vercel_verified: false,
      vercel_nameservers_set: false,
      verification_txt_host: null,
      verification_txt_value: null,
      verification_attempts: 0,
      last_error: null,
    });

    await insertLog("success", `Domain added: ${domain}`, {
      domain,
      id: domainRecord.id,
    });

    // Start Vercel setup (async, don't wait)
    addDomainToProject(domain).catch((err) => {
      console.error(`Vercel setup failed for ${domain}:`, err);
      insertLog("error", `Vercel setup failed: ${err.message}`, { domain });
    });

    return NextResponse.json<AddExistingResponse>({
      success: true,
      domain,
    });
  } catch (error) {
    console.error("Add existing domain error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Add existing failed: ${message}`, { error: message });
    return NextResponse.json<AddExistingResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
