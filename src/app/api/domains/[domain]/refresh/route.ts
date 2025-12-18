/**
 * Domain Refresh API
 *
 * POST /api/domains/[domain]/refresh
 *
 * Forces a re-check of DNS and Vercel verification status.
 * Updates the domain record with current state.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  getDomainByName,
  updateDomain,
  insertLog,
} from "@/lib/supabase";
import { getDnsRecords } from "@/lib/namesilo";
import { getDomainStatus, verifyDomain } from "@/lib/vercel";
import { isAuthorized } from "@/lib/auth";
import { normalizeDomainParam } from "@/lib/route-utils";
import { VERCEL_IP } from "@/lib/constants";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

export interface RefreshResponse {
  success: boolean;
  domain?: string;
  status?: {
    vercelAdded: boolean;
    vercelVerified: boolean;
    aRecordCorrect: boolean;
    currentARecord?: string;
  };
  error?: string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
): Promise<NextResponse> {
  /* v8 ignore if -- @preserve Tested in auth.test.ts */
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

    await insertLog("info", `Refresh requested: ${domain}`, { domain });

    // Get domain from our database
    const dbDomain = await getDomainByName(domain);
    if (!dbDomain) {
      await insertLog("error", `Domain not found in system: ${domain}`, { domain });
      return NextResponse.json<RefreshResponse>({
        success: false,
        error: "Domain not found in system",
      });
    }

    // Check Vercel status
    let vercelAdded = dbDomain.vercel_domain_added;
    let vercelVerified = dbDomain.vercel_verified;

    try {
      const vercelStatus = await getDomainStatus(domain);
      if (vercelStatus) {
        vercelAdded = true;
        vercelVerified = vercelStatus.verified;

        // If not verified, try to verify now
        if (!vercelVerified) {
          await insertLog("info", `Attempting Vercel verification: ${domain}`, { domain });
          const verifyResult = await verifyDomain(domain);
          vercelVerified = verifyResult.verified;
        }
      }
    } catch (err) {
      console.error(`Failed to check Vercel status for ${domain}:`, err);
      // Continue with database values
    }

    // Check DNS A record
    let aRecordCorrect = false;
    let currentARecord: string | undefined;

    try {
      const records = await getDnsRecords(domain);
      const aRecord = records.find(
        (r) => r.type === "A" && (r.host === domain || r.host === "")
      );
      if (aRecord) {
        currentARecord = aRecord.value;
        aRecordCorrect = aRecord.value === VERCEL_IP;
      }
    } catch (err) {
      console.error(`Failed to check DNS for ${domain}:`, err);
      // Continue without DNS info
    }

    // Update database with new status
    await updateDomain(dbDomain.id, {
      vercel_domain_added: vercelAdded,
      vercel_verified: vercelVerified,
      verification_attempts: dbDomain.verification_attempts + 1,
      last_error: null,
    });

    const statusSummary = [
      vercelAdded ? "Vercel:added" : "Vercel:not-added",
      vercelVerified ? "verified" : "unverified",
      aRecordCorrect ? "A-record:OK" : `A-record:${currentARecord || "missing"}`,
    ].join(", ");

    await insertLog("success", `Refresh complete: ${domain} (${statusSummary})`, {
      domain,
      vercelAdded,
      vercelVerified,
      aRecordCorrect,
      currentARecord,
    });

    return NextResponse.json<RefreshResponse>({
      success: true,
      domain,
      status: {
        vercelAdded,
        vercelVerified,
        aRecordCorrect,
        currentARecord,
      },
    });
  } catch (error) {
    console.error("Refresh error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `Refresh failed: ${message}`, { error: message });
    return NextResponse.json<RefreshResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
