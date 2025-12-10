/**
 * Blocking Middleware Template for Target Project
 *
 * Copy this file to your target Vercel project and adapt as needed.
 * This handles:
 * 1. Blocking "Cat" based on iOS version and/or IP
 * 2. Checking domain state (disabled, redirect) from Supabase
 *
 * Required in target project:
 * - SUPABASE_URL env var
 * - SUPABASE_SERVICE_ROLE_KEY env var (or use anon key with RLS)
 *
 * Add to next.config.js:
 *   matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)']
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// =============================================================================
// CONFIGURATION - Edit these values
// =============================================================================

interface BlockConfig {
  // Cat's exact iOS version string from User-Agent
  // Example: "iPhone OS 17_4_1" or "CPU iPhone OS 17_4_1 like Mac OS X"
  catIosVersions: string[];

  // Frank's iOS version (will NEVER be blocked, even from suspicious IPs)
  frankIosVersion: string;

  // IP addresses that may be shared between Cat and Frank
  // Used for secondary blocking when Cat upgrades iOS
  suspiciousIps: string[];
}

const BLOCK_CONFIG: BlockConfig = {
  // TODO: Fill in Cat's iOS version(s) from your logs
  catIosVersions: [
    // "iPhone OS 17_4_1",
  ],

  // TODO: Fill in Frank's iOS version
  frankIosVersion: "",

  // TODO: Fill in suspicious IP addresses
  suspiciousIps: [
    // "192.168.1.100",
  ],
};

// =============================================================================
// BLOCKING LOGIC
// =============================================================================

function shouldBlock(request: NextRequest): boolean {
  const ua = request.headers.get("user-agent") || "";
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  // Rule 1: Block if UA contains Cat's exact iOS version
  for (const catVersion of BLOCK_CONFIG.catIosVersions) {
    if (catVersion && ua.includes(catVersion)) {
      console.log(`Blocked: UA matches Cat's iOS version (${catVersion})`);
      return true;
    }
  }

  // Rule 2: Block if IP is suspicious AND UA does NOT match Frank's iOS version
  if (BLOCK_CONFIG.suspiciousIps.includes(ip)) {
    if (BLOCK_CONFIG.frankIosVersion && ua.includes(BLOCK_CONFIG.frankIosVersion)) {
      // This is Frank, don't block
      console.log(`Allowed: Suspicious IP but Frank's iOS version`);
      return false;
    }
    // Suspicious IP and not Frank
    console.log(`Blocked: Suspicious IP (${ip}) and not Frank`);
    return true;
  }

  return false;
}

// =============================================================================
// DOMAIN STATE CHECK
// =============================================================================

interface DomainState {
  disabled: boolean;
  redirect_to: string | null;
}

async function getDomainState(host: string): Promise<DomainState | null> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.warn("Supabase credentials not configured");
    return null;
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase
      .from("domains")
      .select("disabled, redirect_to")
      .eq("domain", host)
      .single();

    if (error || !data) {
      return null;
    }

    return data;
  } catch (error) {
    console.error("Error fetching domain state:", error);
    return null;
  }
}

// =============================================================================
// MIDDLEWARE
// =============================================================================

export async function middleware(request: NextRequest) {
  const host = request.headers.get("host") || "";

  // Check blocking rules first
  if (shouldBlock(request)) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // Check domain state from Supabase
  const domainState = await getDomainState(host);

  if (domainState) {
    // Domain is disabled
    if (domainState.disabled) {
      // If there's a redirect URL, use it; otherwise 404
      if (domainState.redirect_to) {
        return NextResponse.redirect(domainState.redirect_to, 302);
      }
      return new NextResponse("Not Found", { status: 404 });
    }

    // Domain has a redirect set (but not disabled)
    if (domainState.redirect_to) {
      return NextResponse.redirect(domainState.redirect_to, 302);
    }
  }

  // Allow request to continue
  return NextResponse.next();
}

// Configure which paths this middleware runs on
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!api|_next/static|_next/image|favicon.ico).*)",
  ],
};
