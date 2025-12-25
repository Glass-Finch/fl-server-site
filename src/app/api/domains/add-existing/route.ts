/**
 * Add Existing Domain API
 *
 * POST /api/domains/add-existing
 * Body: { domain: string, registrar?: 'namesilo' | 'namecheap' }
 *
 * Adds a domain that the user already owns on a registrar.
 * Verifies ownership via registrar API before adding.
 */

import { NextRequest, NextResponse } from "next/server";
import { getRegistrarClient, isValidRegistrar } from "@/lib/registrar";
import { getDomainByName, insertDomain, insertLog, Registrar } from "@/lib/supabase";
import { validateDomain, parseDomainInput } from "@/lib/domain-validation";
import { addDomainToProject } from "@/lib/vercel";
import { isAuthorized } from "@/lib/auth";
import { logError } from "@/lib/logger";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

interface AddExistingRequest {
  domain: string;
  registrar?: string; // 'namesilo' or 'namecheap', defaults to 'namesilo'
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
      return NextResponse.json({ error: "Invalid JSON in request body" }, { status: 400 });
    }
    const { domain: domainInput, registrar: registrarInput } = body;

    if (!domainInput) {
      return NextResponse.json({ error: "Missing domain parameter" }, { status: 400 });
    }

    // Validate registrar (default to namesilo, normalize case)
    const registrarValue = (registrarInput || "namesilo").toLowerCase();
    if (!isValidRegistrar(registrarValue)) {
      return NextResponse.json(
        { error: "Invalid registrar. Must be 'namesilo' or 'namecheap'" },
        { status: 400 }
      );
    }
    // Safe to cast after validation
    const registrar: Registrar = registrarValue as Registrar;

    // Validate domain format
    const validation = validateDomain(domainInput);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const domain = validation.normalized!;
    const { label, tld } = parseDomainInput(domain);

    await insertLog("info", `Adding existing domain: ${domain} (${registrar})`, {
      domain,
      registrar,
    });

    // Check if already in our system
    const existing = await getDomainByName(domain);
    if (existing) {
      await insertLog("warn", `Domain already managed: ${domain}`, { domain });
      return NextResponse.json<AddExistingResponse>(
        { success: false, error: "Domain is already managed in this system" },
        { status: 409 }
      );
    }

    // Verify ownership via registrar
    const registrarClient = getRegistrarClient(registrar);
    const registrarName = registrar === "namesilo" ? "NameSilo" : "Namecheap";
    await insertLog("info", `Verifying ownership of ${domain} via ${registrar}...`, {
      domain,
      registrar,
    });
    const ownershipResult = await registrarClient.verifyDomainOwnership(domain);

    if (ownershipResult.error) {
      await insertLog("error", `Failed to verify domain ownership: ${ownershipResult.error}`, {
        domain,
        registrar,
      });
      return NextResponse.json<AddExistingResponse>(
        {
          success: false,
          error: `${registrarName} API error: ${ownershipResult.error}`,
        },
        { status: 502 }
      );
    }

    if (!ownershipResult.owned) {
      await insertLog("error", `Domain not found in ${registrarName} account: ${domain}`, {
        domain,
        registrar,
      });
      return NextResponse.json<AddExistingResponse>(
        { success: false, error: `Domain not found in your ${registrarName} account` },
        { status: 404 }
      );
    }

    await insertLog("success", `Ownership verified: ${domain}`, { domain, registrar });

    // Insert into database (cost = 0 since already owned)
    const domainRecord = await insertDomain({
      domain,
      /* v8 ignore next 2 -- @preserve Defensive: parseDomainInput always returns values for valid domains */
      label: label || domain.split(".")[0],
      tld: tld || "online",
      cost_usd: 0, // Already owned, no purchase cost
      registrar, // Track which registrar owns this domain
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
    void addDomainToProject(domain).catch((err) => {
      void logError("addDomainToProject", err, { domain });
    });

    return NextResponse.json<AddExistingResponse>({
      success: true,
      domain,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await logError("POST /api/domains/add-existing", error, { message });
    return NextResponse.json<AddExistingResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
