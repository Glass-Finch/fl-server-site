/**
 * Domain Availability Check API
 *
 * GET /api/domains/check?domain=cooldomain.online
 *
 * Checks if a domain is available for purchase via NameSilo.
 * Also checks if domain is already managed in our system.
 */

import { NextRequest, NextResponse } from "next/server";
import { checkAvailability } from "@/lib/namesilo";
import { getDomainByName, insertLog } from "@/lib/supabase";
import { validateDomain } from "@/lib/domain-validation";

// Force dynamic rendering - this route uses searchParams
export const dynamic = "force-dynamic";

export interface DomainCheckResponse {
  domain: string;
  available: boolean;
  price?: number;
  isPremium?: boolean;
  renewPrice?: number;
  alreadyManaged?: boolean;
  reason?: string;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const searchParams = request.nextUrl.searchParams;
    const domainInput = searchParams.get("domain");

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

    // Log the check
    await insertLog("info", `Checking availability: ${domain}`, { domain });

    // Check if already managed in our system
    const existing = await getDomainByName(domain);
    if (existing) {
      await insertLog("info", `Domain already managed: ${domain}`, { domain });
      return NextResponse.json<DomainCheckResponse>({
        domain,
        available: false,
        alreadyManaged: true,
        reason: "Domain is already managed in this system",
      });
    }

    // Check availability via NameSilo
    const result = await checkAvailability([domain]);

    // Check if domain is in available list
    const availableInfo = result.available.find(
      (d) => d.domain.toLowerCase() === domain.toLowerCase()
    );

    if (availableInfo) {
      const response: DomainCheckResponse = {
        domain,
        available: true,
        price: availableInfo.price,
        renewPrice: availableInfo.renew,
        isPremium: availableInfo.premium === 1,
      };

      const priceStr = `$${availableInfo.price.toFixed(2)}/yr`;
      const premiumStr = availableInfo.premium === 1 ? " (PREMIUM)" : "";
      await insertLog("success", `Available: ${domain} - ${priceStr}${premiumStr}`, {
        domain,
        price: availableInfo.price,
        isPremium: availableInfo.premium === 1,
      });

      return NextResponse.json(response);
    }

    // Check if domain is in unavailable list
    const isUnavailable = result.unavailable.some(
      (d) => d.toLowerCase() === domain.toLowerCase()
    );

    if (isUnavailable) {
      await insertLog("info", `Not available: ${domain} (already registered)`, { domain });
      return NextResponse.json<DomainCheckResponse>({
        domain,
        available: false,
        reason: "Domain is already registered by someone else",
      });
    }

    // Domain not in either list - might be invalid TLD or API issue
    await insertLog("warn", `Unknown status for: ${domain}`, { domain });
    return NextResponse.json<DomainCheckResponse>({
      domain,
      available: false,
      reason: "Unable to determine availability",
    });
  } catch (error) {
    console.error("Domain check error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Check failed: ${message}`, { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
