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
  setVercelARecord,
  checkAvailability,
} from "@/lib/namesilo";
import {
  addDomainToProject,
  verifyDomain,
  parseVerificationInfo,
} from "@/lib/vercel";
import {
  getAllProcessedTrackIds,
  insertDomain,
  updateDomain,
  getDomainsNeedingVercelSetup,
  getDomainsNeedingVerification,
  getDomainsNeedingNameservers,
  updateSyncState,
  acquireSyncLock,
  releaseSyncLock,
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
// Phase A: Process the SINGLE most recent track only
// -----------------------------------------------------------------------------

async function processMostRecentTrack(
  tracks: PlaylistTrack[],
  result: SyncResult
): Promise<void> {
  const processedTrackIds = await getAllProcessedTrackIds();
  const limits = getBudgetLimits();
  const dryRun = isDryRun();

  // Get the SINGLE most recent track (tracks are sorted by added_at DESC)
  const mostRecent = tracks.find((t) => t.track && t.track.id);

  if (!mostRecent || !mostRecent.track) {
    console.log("No tracks in playlist");
    result.newTracks = 0;
    return;
  }

  const track = mostRecent.track;
  const trackId = track.id;
  const trackName = track.name;

  // If the most recent track is already processed, we're done - nothing to do
  if (processedTrackIds.has(trackId)) {
    console.log(`Most recent track "${trackName}" already processed - nothing to do`);
    result.newTracks = 0;
    return;
  }

  // We have ONE new track to process
  result.newTracks = 1;
  console.log(`Processing most recent track: "${trackName}" (${trackId})`);

  // Check budget
  const budget = await checkBudget();
  if (!budget.canRegister) {
    const reason = `Budget exceeded: $${budget.today.total_cost_usd} spent, ${budget.today.domain_count} domains today`;
    console.log(reason);
    result.errors.push(reason);
    result.details.skipped.push(`${trackName}: ${reason}`);
    return;
  }

  // Generate domain candidates
  const candidates = generateDomainCandidates(trackName);
  if (candidates.length === 0) {
    const reason = `Track name too short: "${trackName}"`;
    console.log(reason);
    result.details.skipped.push(reason);
    return;
  }

  if (dryRun) {
    console.log(`[DRY RUN] Would check availability for: ${candidates.slice(0, 5).join(", ")}...`);
    result.details.skipped.push(`${trackName}: DRY_RUN mode`);
    return;
  }

  try {
    // Find available domain
    const available = await findAvailableDomain(candidates, limits.maxCostPerDomain);

    if (!available) {
      const reason = `No available domain found for "${trackName}"`;
      console.log(reason);
      result.errors.push(reason);
      result.details.skipped.push(reason);
      return;
    }

    console.log(`Found available domain: ${available.domain} ($${available.price})`);

    // Pre-registration check: verify domain is STILL available right before registering
    const preCheck = await checkAvailability([available.domain]);
    const stillAvailable = preCheck.available.some(
      (d) => d.domain === available.domain && d.premium === 0 && d.price <= limits.maxCostPerDomain
    );

    if (!stillAvailable) {
      const reason = `Domain ${available.domain} no longer available (pre-registration check failed)`;
      console.error(reason);
      result.errors.push(reason);
      return;
    }

    console.log(`Pre-registration check passed for ${available.domain}`);

    // Register domain
    const registration = await registerDomain(available.domain);

    if (registration.code !== "300" && registration.code !== "301") {
      const reason = `Failed to register ${available.domain}: ${registration.detail}`;
      console.error(reason);
      result.errors.push(reason);
      return;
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

  // Step 3: Set A record for verified domains to point to Vercel
  const domainsNeedingDnsSetup = await getDomainsNeedingNameservers();

  for (const domain of domainsNeedingDnsSetup) {
    console.log(`Setting A record for: ${domain.domain}`);

    if (dryRun) {
      console.log(`[DRY RUN] Would set A record for ${domain.domain}`);
      continue;
    }

    try {
      await setVercelARecord(domain.domain);

      await updateDomain(domain.domain, {
        vercel_nameservers_set: true,  // Reusing this field to mean "DNS configured"
        last_error: null,
      });

      console.log(`A record set: ${domain.domain}`);
      result.nameserversUpdated++;
      result.details.nameserversSet.push(domain.domain);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error setting A record for ${domain.domain}:`, message);
      await updateDomain(domain.domain, { last_error: message });
      result.errors.push(`DNS setup ${domain.domain}: ${message}`);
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

  // Generate unique lock ID for this sync run
  const lockId = `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // Try to acquire sync lock (prevents concurrent syncs)
  const lockAcquired = await acquireSyncLock(lockId);
  if (!lockAcquired) {
    return NextResponse.json(
      { error: "Sync already in progress", lockId },
      { status: 409 }
    );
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
    console.log(`Lock ID: ${lockId}`);
    console.log(`DRY_RUN: ${result.dryRun}`);

    // Get playlist tracks (sorted by added_at DESC - most recent first)
    const tracks = await getAllPlaylistTracks();
    console.log(`Fetched ${tracks.length} tracks from playlist`);

    // Phase A: Process ONLY the single most recent track (if not already processed)
    await processMostRecentTrack(tracks, result);

    // Phase B: Vercel integration for any pending domains
    await setupVercelDomains(result);

    // Update sync state timestamp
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
  } finally {
    // Always release the lock when done
    await releaseSyncLock(lockId);
  }
}

// Also support GET for manual testing
export async function GET(_request: NextRequest): Promise<NextResponse> {
  return NextResponse.json({
    message: "Use POST to trigger sync",
    dryRun: isDryRun(),
    budgetLimits: getBudgetLimits(),
  });
}
