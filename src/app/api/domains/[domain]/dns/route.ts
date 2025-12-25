/**
 * Domain DNS Details API
 *
 * GET /api/domains/[domain]/dns
 *
 * Returns DNS configuration for a domain including:
 * - Current DNS records from registrar (NameSilo or Namecheap)
 * - Vercel verification status
 * - Expected vs actual configuration
 */

import { NextRequest, NextResponse } from "next/server";
import { getDomainByName, insertLog } from "@/lib/supabase";
import { getRegistrarClient, DnsRecord } from "@/lib/registrar";
import { getDomainInfo } from "@/lib/namesilo";
import { isAuthorized } from "@/lib/auth";
import { normalizeDomainParam } from "@/lib/route-utils";
import { VERCEL_IP } from "@/lib/constants";
import { logError } from "@/lib/logger";

// Force dynamic rendering - this route reads headers for auth
export const dynamic = "force-dynamic";

export interface DnsDetailsResponse {
  success: boolean;
  domain?: string;
  registrar?: string;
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
  registrarInfo?: {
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
      return NextResponse.json({ error: "Missing domain parameter" }, { status: 400 });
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

    // Get registrar client based on domain's registrar
    const registrar = dbDomain.registrar || "namesilo";
    const registrarClient = getRegistrarClient(registrar);

    // Fetch DNS records from registrar
    let records: DnsRecord[] = [];
    try {
      records = await registrarClient.getDnsRecords(domain);
    } catch {
      // Continue - DNS records are optional info
    }

    // Fetch domain info (only available for NameSilo currently)
    let registrarInfo = null;
    if (registrar === "namesilo") {
      try {
        const info = await getDomainInfo(domain);
        if (info) {
          registrarInfo = {
            created: info.created,
            expires: info.expires,
            status: info.status,
            locked: info.locked,
            autoRenew: info.auto_renew,
          };
        }
      } catch {
        // Continue - domain info is optional
      }
    }

    // Check if A record points to Vercel
    const aRecord = records.find(
      (r) => r.type === "A" && (r.name === "@" || r.name === domain || r.name === "")
    );
    const hasCorrectARecord = aRecord?.address === VERCEL_IP;

    await insertLog("success", `DNS details fetched: ${domain}`, {
      domain,
      registrar,
      recordCount: records.length,
      hasCorrectARecord,
    });

    return NextResponse.json<DnsDetailsResponse>({
      success: true,
      domain,
      registrar,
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
      registrarInfo: registrarInfo ?? undefined,
      expectedARecord: VERCEL_IP,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await logError("GET /api/domains/[domain]/dns", error, { message });
    return NextResponse.json<DnsDetailsResponse>(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
