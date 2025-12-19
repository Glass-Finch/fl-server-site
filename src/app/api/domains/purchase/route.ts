/**
 * Domain Purchase API
 *
 * POST /api/domains/purchase
 * Body: { domain: string, overrideBudget?: boolean }
 *
 * Purchases a domain via NameSilo and sets up Vercel deployment.
 * Manual purchases can optionally override budget limits.
 */

import { NextRequest, NextResponse } from "next/server";
import { registerDomain, checkAvailability } from "@/lib/namesilo";
import {
  getDomainByName,
  insertDomain,
  insertLog,
  acquireSyncLock,
  releaseSyncLock,
} from "@/lib/supabase";
import { canAffordDomain, recordDomainCost, isDryRun } from "@/lib/budget";
import { validateDomain, parseDomainInput } from "@/lib/domain-validation";
import { addDomainToProject } from "@/lib/vercel";
import { isAuthorized } from "@/lib/auth";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

interface PurchaseRequest {
  domain: string;
  overrideBudget?: boolean;
}

export interface PurchaseResponse {
  success: boolean;
  domain?: string;
  price?: number;
  error?: string;
  dryRun?: boolean;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  /* v8 ignore if -- @preserve Tested in auth.test.ts */
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const lockId = `purchase-${Date.now()}`;
  let lockAcquired = false;

  try {
    // Parse request body
    let body: PurchaseRequest;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }
    const { domain: domainInput, overrideBudget = false } = body;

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

    await insertLog("info", `Purchase requested: ${domain}${overrideBudget ? " (budget override)" : ""}`, {
      domain,
      overrideBudget,
    });

    // Check if already in our system
    const existing = await getDomainByName(domain);
    if (existing) {
      return NextResponse.json<PurchaseResponse>({
        success: false,
        error: "Domain is already managed in this system",
      });
    }

    // Acquire sync lock to prevent concurrent purchases
    lockAcquired = await acquireSyncLock(lockId);
    if (!lockAcquired) {
      await insertLog("warn", `Purchase blocked: sync in progress`, { domain });
      return NextResponse.json<PurchaseResponse>({
        success: false,
        error: "Another sync is in progress. Try again in a moment.",
      });
    }

    // Check availability and get price
    const availability = await checkAvailability([domain]);
    const availableInfo = availability.available.find(
      (d) => d.domain.toLowerCase() === domain.toLowerCase()
    );

    if (!availableInfo) {
      await insertLog("error", `Domain not available: ${domain}`, { domain });
      return NextResponse.json<PurchaseResponse>({
        success: false,
        error: "Domain is not available for purchase",
      });
    }

    const price = availableInfo.price;

    // Validate price is non-negative
    if (price < 0) {
      await insertLog("error", `Invalid price from registrar: ${domain} ($${price})`, {
        domain,
        price,
      });
      return NextResponse.json<PurchaseResponse>(
        { success: false, error: "Invalid price returned from registrar" },
        { status: 400 }
      );
    }

    // Premium domain warning
    if (availableInfo.premium === 1 && price > 50 && !overrideBudget) {
      await insertLog("warn", `Premium domain requires confirmation: ${domain} ($${price})`, {
        domain,
        price,
      });
      return NextResponse.json<PurchaseResponse>({
        success: false,
        error: `Premium domain costs $${price.toFixed(2)}. Use budget override to confirm.`,
        price,
      });
    }

    // Check budget (unless overridden)
    if (!overrideBudget) {
      const canAfford = await canAffordDomain(price);
      if (!canAfford) {
        await insertLog("error", `Budget exceeded for ${domain} ($${price})`, {
          domain,
          price,
        });
        return NextResponse.json<PurchaseResponse>({
          success: false,
          error: "Budget exceeded. Use budget override to proceed anyway.",
          price,
        });
      }
    } else {
      await insertLog("warn", `Budget override used for ${domain} ($${price})`, {
        domain,
        price,
      });
    }

    // Check dry run mode
    if (isDryRun()) {
      await insertLog("info", `[DRY RUN] Would purchase: ${domain} for $${price}`, {
        domain,
        price,
        dryRun: true,
      });
      return NextResponse.json<PurchaseResponse>({
        success: true,
        domain,
        price,
        dryRun: true,
      });
    }

    // Register domain with NameSilo
    await insertLog("info", `Registering ${domain} with NameSilo...`, { domain, price });
    const registration = await registerDomain(domain);

    if (registration.code !== "300") {
      await insertLog("error", `Registration failed: ${registration.detail}`, {
        domain,
        code: registration.code,
        detail: registration.detail,
      });
      return NextResponse.json<PurchaseResponse>({
        success: false,
        error: `Registration failed: ${registration.detail}`,
      });
    }

    // Record spending
    await recordDomainCost(price);

    // Insert into database
    const domainRecord = await insertDomain({
      domain,
      /* v8 ignore start -- @preserve Defensive: parseDomainInput always returns values for valid domains */
      label: label || domain.split(".")[0],
      tld: tld || "online",
      /* v8 ignore stop */
      cost_usd: price,
      track_id: "", // Manual domain - no track association
      track_name: "Manual Registration",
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

    await insertLog("success", `Domain registered: ${domain} ($${price})`, {
      domain,
      price,
      id: domainRecord.id,
    });

    // Start Vercel setup (async, don't wait)
    addDomainToProject(domain).catch((err) => {
      console.error(`Vercel setup failed for ${domain}:`, err);
      insertLog("error", `Vercel setup failed: ${err.message}`, { domain });
    });

    return NextResponse.json<PurchaseResponse>({
      success: true,
      domain,
      price,
    });
  } catch (error) {
    console.error("Purchase error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Purchase failed: ${message}`, { error: message });
    return NextResponse.json<PurchaseResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  } finally {
    if (lockAcquired) {
      await releaseSyncLock(lockId);
    }
  }
}
