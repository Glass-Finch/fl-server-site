/**
 * Sync API Route
 *
 * POST /api/sync
 *
 * This endpoint is called by GitHub Actions every 5 minutes to:
 * 1. Check Spotify playlist for new tracks
 * 2. Register domains for new tracks
 * 3. Set up Vercel integration (add domain, verify, change nameservers)
 *
 * Requires Authorization header with SYNC_SECRET
 */

import { NextRequest, NextResponse } from "next/server";
import { getAllPlaylistTracks, getPlaylistSnapshotId, PlaylistTrack } from "@/lib/spotify";
import { generateDomainCandidates, parseDomain } from "@/lib/domain-generator";
import {
  findAvailableDomain,
  registerDomain,
  addDnsRecord,
  changeNameServers,
} from "@/lib/namesilo";
import {
  addDomainToProject,
  verifyDomain,
  parseVerificationInfo,
  VERCEL_NAMESERVERS,
} from "@/lib/vercel";
import {
  getAllProcessedTrackIds,
  insertDomain,
  updateDomain,
  getDomainsNeedingVercelSetup,
  getDomainsNeedingVerification,
  getDomainsNeedingNameservers,
  updateSyncState,
  Domain,
} from "@/lib/supabase";
import { checkBudget, recordDomainCost, isDryRun, getBudgetLimits } from "@/lib/budget";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

interface SyncResult {
  success: boolean;
  timestamp: string;
  dryRun: boolean;
  newTracks: number;
  domainsRegistered: number;
  domainsAddedToVercel: number;
  domainsVerified: number;
  nameserversUpdated: number;
  errors: string[];
  details: {
    registered: string[];
    addedToVercel: string[];
    verified: string[];
    nameserversSet: string[];
    skipped: string[];
  };
}

// -----------------------------------------------------------------------------
// Auth Helper
// -----------------------------------------------------------------------------

function verifyAuth(request: NextRequest): boolean {
  const syncSecret = process.env.SYNC_SECRET;
  if (!syncSecret) {
    console.warn("SYNC_SECRET not set, allowing request");
    return true;
  }

  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return false;
  }

  // Support "Bearer <token>" format
  const token = authHeader.replace(/^Bearer\s+/i, "");
  return token === syncSecret;
}

// -----------------------------------------------------------------------------
// Phase A: Process new tracks
// -----------------------------------------------------------------------------

async function processNewTracks(
  tracks: PlaylistTrack[],
  result: SyncResult
): Promise<void> {
  const processedTrackIds = await getAllProcessedTrackIds();
  const limits = getBudgetLimits();
  const dryRun = isDryRun();

  // Filter to new tracks only (excluding local files)
  const newTracks = tracks.filter(
    (t) => t.track && t.track.id && !processedTrackIds.has(t.track.id)
  );

  result.newTracks = newTracks.length;

  if (newTracks.length === 0) {
    console.log("No new tracks to process");
    return;
  }

  console.log(`Found ${newTracks.length} new track(s) to process`);

  for (const { track } of newTracks) {
    if (!track) continue;

    const trackId = track.id;
    const trackName = track.name;

    console.log(`Processing track: "${trackName}" (${trackId})`);

    // Check budget
    const budget = await checkBudget();
    if (!budget.canRegister) {
      const reason = `Budget exceeded: $${budget.today.total_cost_usd} spent, ${budget.today.domain_count} domains today`;
      console.log(reason);
      result.errors.push(reason);
      result.details.skipped.push(`${trackName}: ${reason}`);
      break; // Stop processing more tracks
    }

    // Generate domain candidates
    const candidates = generateDomainCandidates(trackName);
    if (candidates.length === 0) {
      const reason = `Track name too short: "${trackName}"`;
      console.log(reason);
      result.details.skipped.push(reason);
      continue;
    }

    if (dryRun) {
      console.log(`[DRY RUN] Would check availability for: ${candidates.slice(0, 5).join(", ")}...`);
      result.details.skipped.push(`${trackName}: DRY_RUN mode`);
      continue;
    }

    try {
      // Find available domain
      const available = await findAvailableDomain(candidates, limits.maxCostPerDomain);

      if (!available) {
        const reason = `No available domain found for "${trackName}"`;
        console.log(reason);
        result.errors.push(reason);
        result.details.skipped.push(reason);
        continue;
      }

      console.log(`Found available domain: ${available.domain} ($${available.price})`);

      // Register domain
      const registration = await registerDomain(available.domain);

      if (registration.code !== "300" && registration.code !== "301") {
        const reason = `Failed to register ${available.domain}: ${registration.detail}`;
        console.error(reason);
        result.errors.push(reason);
        continue;
      }

      console.log(`Registered domain: ${available.domain}`);

      // Parse domain parts
      const { label, tld } = parseDomain(available.domain);

      // Store in database
      await insertDomain({
        domain: available.domain,
        label,
        tld,
        cost_usd: available.price,
        track_id: trackId,
        track_name: trackName,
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

      // Record cost
      await recordDomainCost(available.price);

      result.domainsRegistered++;
      result.details.registered.push(`${available.domain} ($${available.price})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error processing track "${trackName}":`, message);
      result.errors.push(`${trackName}: ${message}`);
    }
  }
}

// -----------------------------------------------------------------------------
// Phase B: Vercel integration
// -----------------------------------------------------------------------------

async function setupVercelDomains(result: SyncResult): Promise<void> {
  const dryRun = isDryRun();

  // Step 1: Add domains to Vercel that haven't been added yet
  const domainsNeedingSetup = await getDomainsNeedingVercelSetup();

  for (const domain of domainsNeedingSetup) {
    console.log(`Adding domain to Vercel: ${domain.domain}`);

    if (dryRun) {
      console.log(`[DRY RUN] Would add ${domain.domain} to Vercel`);
      continue;
    }

    try {
      // Add domain to Vercel project
      const vercelResult = await addDomainToProject(domain.domain);

      // Parse verification info
      const verificationInfo = parseVerificationInfo(vercelResult);

      // Add TXT record for verification if needed
      if (verificationInfo && !vercelResult.verified) {
        console.log(`Adding TXT record: ${verificationInfo.host} = ${verificationInfo.value}`);

        await addDnsRecord(
          domain.domain,
          "TXT",
          verificationInfo.host,
          verificationInfo.value
        );
      }

      // Update database
      await updateDomain(domain.domain, {
        vercel_domain_added: true,
        vercel_verified: vercelResult.verified,
        verification_txt_host: verificationInfo?.host || null,
        verification_txt_value: verificationInfo?.value || null,
        last_error: null,
      });

      result.domainsAddedToVercel++;
      result.details.addedToVercel.push(domain.domain);

      if (vercelResult.verified) {
        result.domainsVerified++;
        result.details.verified.push(domain.domain);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error adding ${domain.domain} to Vercel:`, message);
      await updateDomain(domain.domain, { last_error: message });
      result.errors.push(`Vercel setup ${domain.domain}: ${message}`);
    }
  }

  // Step 2: Verify domains that have been added but not verified
  const domainsNeedingVerification = await getDomainsNeedingVerification();

  for (const domain of domainsNeedingVerification) {
    console.log(`Attempting verification for: ${domain.domain} (attempt ${domain.verification_attempts + 1})`);

    if (dryRun) {
      console.log(`[DRY RUN] Would verify ${domain.domain}`);
      continue;
    }

    try {
      const verifyResult = await verifyDomain(domain.domain);

      await updateDomain(domain.domain, {
        vercel_verified: verifyResult.verified,
        verification_attempts: domain.verification_attempts + 1,
        last_error: verifyResult.verified ? null : "Verification pending",
      });

      if (verifyResult.verified) {
        console.log(`Domain verified: ${domain.domain}`);
        result.domainsVerified++;
        result.details.verified.push(domain.domain);
      } else {
        console.log(`Domain not yet verified: ${domain.domain}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error verifying ${domain.domain}:`, message);
      await updateDomain(domain.domain, {
        verification_attempts: domain.verification_attempts + 1,
        last_error: message,
      });
    }
  }

  // Step 3: Update nameservers for verified domains
  const domainsNeedingNameservers = await getDomainsNeedingNameservers();

  for (const domain of domainsNeedingNameservers) {
    console.log(`Updating nameservers for: ${domain.domain}`);

    if (dryRun) {
      console.log(`[DRY RUN] Would change nameservers for ${domain.domain}`);
      continue;
    }

    try {
      await changeNameServers(domain.domain, VERCEL_NAMESERVERS);

      await updateDomain(domain.domain, {
        vercel_nameservers_set: true,
        last_error: null,
      });

      console.log(`Nameservers updated: ${domain.domain}`);
      result.nameserversUpdated++;
      result.details.nameserversSet.push(domain.domain);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error updating nameservers for ${domain.domain}:`, message);
      await updateDomain(domain.domain, { last_error: message });
      result.errors.push(`Nameservers ${domain.domain}: ${message}`);
    }
  }
}

// -----------------------------------------------------------------------------
// Main handler
// -----------------------------------------------------------------------------

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Verify authentication
  if (!verifyAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result: SyncResult = {
    success: true,
    timestamp: new Date().toISOString(),
    dryRun: isDryRun(),
    newTracks: 0,
    domainsRegistered: 0,
    domainsAddedToVercel: 0,
    domainsVerified: 0,
    nameserversUpdated: 0,
    errors: [],
    details: {
      registered: [],
      addedToVercel: [],
      verified: [],
      nameserversSet: [],
      skipped: [],
    },
  };

  try {
    console.log("Starting sync...");
    console.log(`DRY_RUN: ${result.dryRun}`);

    // Get playlist tracks
    const tracks = await getAllPlaylistTracks();
    console.log(`Fetched ${tracks.length} tracks from playlist`);

    // Phase A: Process new tracks
    await processNewTracks(tracks, result);

    // Phase B: Vercel integration
    await setupVercelDomains(result);

    // Update sync state
    const snapshotId = await getPlaylistSnapshotId();
    await updateSyncState(snapshotId);

    console.log("Sync completed");
    console.log(`Registered: ${result.domainsRegistered}`);
    console.log(`Added to Vercel: ${result.domainsAddedToVercel}`);
    console.log(`Verified: ${result.domainsVerified}`);
    console.log(`Nameservers updated: ${result.nameserversUpdated}`);
    console.log(`Errors: ${result.errors.length}`);

    if (result.errors.length > 0) {
      result.success = false;
    }

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Sync failed:", message);

    result.success = false;
    result.errors.push(message);

    return NextResponse.json(result, { status: 500 });
  }
}

// Also support GET for manual testing
export async function GET(request: NextRequest): Promise<NextResponse> {
  return NextResponse.json({
    message: "Use POST to trigger sync",
    dryRun: isDryRun(),
    budgetLimits: getBudgetLimits(),
  });
}
