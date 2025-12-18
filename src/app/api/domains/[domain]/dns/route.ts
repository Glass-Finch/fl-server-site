/**
 * Domain DNS Details API
 *
 * GET /api/domains/[domain]/dns
 *
 * Returns DNS configuration for a domain including:
 * - Current DNS records from NameSilo
 * - Vercel verification status
 * - Expected vs actual configuration
 */

import { NextRequest, NextResponse } from "next/server";
import { getDomainByName, insertLog } from "@/lib/supabase";
import { getDnsRecords, getDomainInfo, DnsRecord } from "@/lib/namesilo";
import { isAuthorized } from "@/lib/auth";
import { normalizeDomainParam } from "@/lib/route-utils";
import { VERCEL_IP } from "@/lib/constants";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

export interface DnsDetailsResponse {
  success: boolean;
  domain?: string;
  records?: DnsRecord[];
  verification?: {
    txtHost: string | null;
    txtValue: string | null;
    verified: boolean;
    attempts: number;
  };
  vercel?: {
    added: boolean;
    verified: boolean;
    nameserversSet: boolean;
  };
  namesilo?: {
    created: string;
    expires: string;
    status: string;
    locked: boolean;
    autoRenew: boolean;
  };
  expectedARecord?: string;
  error?: string;
}

export async function GET(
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

    await insertLog("info", `Fetching DNS details: ${domain}`, { domain });

    // Get domain from our database
    const dbDomain = await getDomainByName(domain);
    if (!dbDomain) {
      await insertLog("error", `Domain not found in system: ${domain}`, { domain });
      return NextResponse.json<DnsDetailsResponse>({
        success: false,
        error: "Domain not found in system",
      });
    }

    // Fetch DNS records from NameSilo
    let records: DnsRecord[] = [];
    try {
      records = await getDnsRecords(domain);
    } catch (err) {
      console.error(`Failed to fetch DNS records for ${domain}:`, err);
      // Continue - DNS records are optional info
    }

    // Fetch domain info from NameSilo
    let namesiloInfo = null;
    try {
      const info = await getDomainInfo(domain);
      if (info) {
        namesiloInfo = {
          created: info.created,
          expires: info.expires,
          status: info.status,
          locked: info.locked,
          autoRenew: info.auto_renew,
        };
      }
    } catch (err) {
      console.error(`Failed to fetch domain info for ${domain}:`, err);
      // Continue - domain info is optional
    }

    // Check if A record points to Vercel
    const aRecord = records.find(
      (r) => r.type === "A" && (r.host === domain || r.host === "")
    );
    const hasCorrectARecord = aRecord?.value === VERCEL_IP;

    await insertLog("success", `DNS details fetched: ${domain}`, {
      domain,
      recordCount: records.length,
      hasCorrectARecord,
    });

    return NextResponse.json<DnsDetailsResponse>({
      success: true,
      domain,
      records,
      verification: {
        txtHost: dbDomain.verification_txt_host,
        txtValue: dbDomain.verification_txt_value,
        verified: dbDomain.vercel_verified,
        attempts: dbDomain.verification_attempts,
      },
      vercel: {
        added: dbDomain.vercel_domain_added,
        verified: dbDomain.vercel_verified,
        nameserversSet: dbDomain.vercel_nameservers_set,
      },
      namesilo: namesiloInfo ?? undefined,
      expectedARecord: VERCEL_IP,
    });
  } catch (error) {
    console.error("DNS details error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    await insertLog("error", `DNS details failed: ${message}`, { error: message });
    return NextResponse.json<DnsDetailsResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
