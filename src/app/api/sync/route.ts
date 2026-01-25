/**
 * Sync API Route
 *
 * POST /api/sync
 *
 * This endpoint is called by GitHub Actions every 15 minutes to:
 * 1. Check Spotify playlist for new tracks
 * 2. Register domains for new tracks
 * 3. Set up Vercel integration (add domain, verify, change nameservers)
 *
 * Requires Authorization header with SYNC_SECRET
 */

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  getAllPlaylistTracksWithSnapshot,
  PlaylistTrack,
  getPlaylistSnapshotId,
} from "@/lib/spotify";
import { generateDomainCandidates, parseDomain } from "@/lib/domain-generator";
import {
  findAvailableDomain,
  registerDomain,
  addDnsRecord,
  setVercelARecord,
  checkAvailability,
  getAccountBalance,
} from "@/lib/namesilo";
import {
  notifyDomainDeployed,
  notifyLowFunds,
  notifyOutOfFunds,
  isNotificationsEnabled,
} from "@/lib/notifications";
import { addDomainToProject, verifyDomain, parseVerificationInfo } from "@/lib/vercel";
import {
  getAllProcessedTrackIds,
  insertDomain,
  updateDomain,
  getDomainsNeedingVercelSetup,
  getDomainsNeedingVerification,
  getDomainsNeedingNameservers,
  updateSyncState,
  getSyncState,
  acquireSyncLock,
  releaseSyncLock,
  insertLog,
  upsertPlaylistCache,
  getPlaylistFromCache,
  detectPlaylistChanges,
  recordPlaylistHistory,
} from "@/lib/supabase";
import { checkBudget, recordDomainCost, isDryRun, getBudgetLimits } from "@/lib/budget";
import { logError } from "@/lib/logger";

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

async function processMostRecentTrack(tracks: PlaylistTrack[], result: SyncResult): Promise<void> {
  const processedTrackIds = await getAllProcessedTrackIds();
  const limits = getBudgetLimits();
  const dryRun = isDryRun();

  await insertLog("info", `Checking playlist... found ${tracks.length} tracks`);

  // Get the SINGLE most recent track (tracks are sorted by added_at DESC)
  const mostRecent = tracks.find((t) => t.track && t.track.id);

  if (!mostRecent || !mostRecent.track) {
    console.log("No tracks in playlist");
    await insertLog("warn", "No tracks found in playlist");
    result.newTracks = 0;
    return;
  }

  const track = mostRecent.track;
  const trackId = track.id;
  const trackName = track.name;
  const artist = track.artists?.[0]?.name || "Unknown Artist";

  await insertLog("info", `Most recent track: "${trackName}" by ${artist}`, { trackId });

  // If the most recent track is already processed, we're done - nothing to do
  if (processedTrackIds.has(trackId)) {
    console.log(`Most recent track "${trackName}" already processed - nothing to do`);
    await insertLog("info", `Track "${trackName}" already processed. System idle.`);
    result.newTracks = 0;
    return;
  }

  // We have ONE new track to process
  result.newTracks = 1;
  console.log(`Processing most recent track: "${trackName}" (${trackId})`);
  await insertLog(
    "success",
    `New track detected: "${trackName}". Initiating domain acquisition...`,
    { trackId, artist }
  );

  // Check budget
  await insertLog("info", "Checking budget limits...");
  const budget = await checkBudget();
  if (!budget.canRegister) {
    const reason = `Budget exceeded: $${budget.today.total_cost_usd} spent, ${budget.today.domain_count} domains today`;
    console.log(reason);
    await insertLog("error", reason, {
      spent: budget.today.total_cost_usd,
      domainCount: budget.today.domain_count,
    });
    result.errors.push(reason);
    result.details.skipped.push(`${trackName}: ${reason}`);
    return;
  }
  await insertLog(
    "info",
    `Budget OK: $${budget.today.total_cost_usd}/$${limits.maxDailySpend} daily, ${budget.today.domain_count}/${limits.maxDailyDomains} domains`
  );

  // Generate domain candidates
  const candidates = generateDomainCandidates(trackName);
  if (candidates.length === 0) {
    const reason = `Track name too short: "${trackName}"`;
    console.log(reason);
    await insertLog("warn", reason);
    result.details.skipped.push(reason);
    return;
  }

  await insertLog(
    "info",
    `Generated ${candidates.length} domain candidates: ${candidates.slice(0, 3).join(", ")}...`
  );

  if (dryRun) {
    console.log(`[DRY RUN] Would check availability for: ${candidates.slice(0, 5).join(", ")}...`);
    await insertLog("warn", "[DRY RUN] Skipping registration - dry run mode enabled");
    result.details.skipped.push(`${trackName}: DRY_RUN mode`);
    return;
  }

  try {
    // Find available domain
    await insertLog("info", "Checking domain availability via NameSilo...");
    const available = await findAvailableDomain(candidates, limits.maxCostPerDomain);

    if (!available) {
      const reason = `No available domain found for "${trackName}"`;
      console.log(reason);
      await insertLog("error", reason, { candidates: candidates.slice(0, 5) });
      result.errors.push(reason);
      result.details.skipped.push(reason);
      return;
    }

    console.log(`Found available domain: ${available.domain} ($${available.price})`);
    await insertLog("success", `Domain available: ${available.domain} ($${available.price})`, {
      domain: available.domain,
      price: available.price,
    });

    // Pre-registration check: verify domain is STILL available right before registering
    await insertLog("info", `Pre-registration check for ${available.domain}...`);
    const preCheck = await checkAvailability([available.domain]);
    const stillAvailable = preCheck.available.some(
      (d) => d.domain === available.domain && d.premium === 0 && d.price <= limits.maxCostPerDomain
    );

    if (!stillAvailable) {
      const reason = `Domain ${available.domain} no longer available (pre-registration check failed)`;
      await logError("sync/registerDomain", new Error(reason), { domain: available.domain });
      result.errors.push(reason);
      return;
    }

    console.log(`Pre-registration check passed for ${available.domain}`);
    await insertLog("success", `Pre-registration check passed. Registering ${available.domain}...`);

    // Register domain
    const registration = await registerDomain(available.domain);

    if (registration.code !== "300" && registration.code !== "301") {
      const reason = `Failed to register ${available.domain}: ${registration.detail}`;
      await logError("sync/registerDomain", new Error(reason), {
        domain: available.domain,
        code: registration.code,
      });
      result.errors.push(reason);
      return;
    }

    console.log(`Registered domain: ${available.domain}`);
    await insertLog("success", `Domain registered: ${available.domain}`, {
      domain: available.domain,
      cost: available.price,
    });

    // Parse domain parts
    const { label, tld } = parseDomain(available.domain);

    // Store in database
    await insertLog("info", "Storing domain in database...");
    await insertDomain({
      domain: available.domain,
      label,
      tld,
      cost_usd: available.price,
      registrar: "namesilo", // Automatic sync uses NameSilo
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
    await insertLog("success", `Domain ${available.domain} stored. Budget updated.`);

    result.domainsRegistered++;
    result.details.registered.push(`${available.domain} ($${available.price})`);

    // Check NameSilo balance and notify if low
    if (isNotificationsEnabled()) {
      try {
        const balance = await getAccountBalance();
        if (balance < 1) {
          await notifyOutOfFunds(balance);
        } else {
          await notifyLowFunds(balance); // Only notifies if below threshold
        }
      } catch (balanceErr) {
        const balanceErrMsg = balanceErr instanceof Error ? balanceErr.message : String(balanceErr);
        console.error("Failed to check NameSilo balance:", balanceErr);
        await insertLog("warn", "Failed to check NameSilo balance", { error: balanceErrMsg });
        // Don't fail sync due to balance check failure
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logError("sync/processMostRecentTrack", error, { trackName, trackId });
    result.errors.push(`${trackName}: ${message}`);
  }
}

async function setupVercelDomains(result: SyncResult): Promise<void> {
  const dryRun = isDryRun();

  // Step 1: Add domains to Vercel that haven't been added yet
  const domainsNeedingSetup = await getDomainsNeedingVercelSetup();

  if (domainsNeedingSetup.length > 0) {
    await insertLog("info", `${domainsNeedingSetup.length} domain(s) need Vercel setup`);
  }

  for (const domain of domainsNeedingSetup) {
    console.log(`Adding domain to Vercel: ${domain.domain}`);
    await insertLog("info", `Adding ${domain.domain} to Vercel project...`);

    if (dryRun) {
      console.log(`[DRY RUN] Would add ${domain.domain} to Vercel`);
      await insertLog("warn", `[DRY RUN] Would add ${domain.domain} to Vercel`);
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
        await insertLog("info", `Adding TXT verification record for ${domain.domain}...`);

        await addDnsRecord(domain.domain, "TXT", verificationInfo.host, verificationInfo.value);
        await insertLog("success", `TXT record added for ${domain.domain}`);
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
      await insertLog("success", `${domain.domain} added to Vercel project`);

      if (vercelResult.verified) {
        result.domainsVerified++;
        result.details.verified.push(domain.domain);
        await insertLog("success", `${domain.domain} immediately verified`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await logError("sync/addDomainToVercel", error, { domain: domain.domain });
      await updateDomain(domain.domain, { last_error: message });
      result.errors.push(`Vercel setup ${domain.domain}: ${message}`);
    }
  }

  // Step 2: Verify domains that have been added but not verified
  const domainsNeedingVerification = await getDomainsNeedingVerification();

  if (domainsNeedingVerification.length > 0) {
    await insertLog("info", `${domainsNeedingVerification.length} domain(s) pending verification`);
  }

  for (const domain of domainsNeedingVerification) {
    console.log(
      `Attempting verification for: ${domain.domain} (attempt ${domain.verification_attempts + 1})`
    );
    await insertLog(
      "info",
      `Verifying ${domain.domain} (attempt ${domain.verification_attempts + 1}/10)...`
    );

    if (dryRun) {
      console.log(`[DRY RUN] Would verify ${domain.domain}`);
      await insertLog("warn", `[DRY RUN] Would verify ${domain.domain}`);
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
        await insertLog("success", `${domain.domain} verified with Vercel`);
        result.domainsVerified++;
        result.details.verified.push(domain.domain);
      } else {
        console.log(`Domain not yet verified: ${domain.domain}`);
        await insertLog("info", `${domain.domain} verification pending (DNS propagation)`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await logError("sync/verifyDomain", error, {
        domain: domain.domain,
        attempt: domain.verification_attempts + 1,
      });
      await updateDomain(domain.domain, {
        verification_attempts: domain.verification_attempts + 1,
        last_error: message,
      });
    }
  }

  // Step 3: Set A record for verified domains to point to Vercel
  const domainsNeedingDnsSetup = await getDomainsNeedingNameservers();

  if (domainsNeedingDnsSetup.length > 0) {
    await insertLog("info", `${domainsNeedingDnsSetup.length} domain(s) need DNS A record setup`);
  }

  for (const domain of domainsNeedingDnsSetup) {
    console.log(`Setting A record for: ${domain.domain}`);
    await insertLog("info", `Configuring A record for ${domain.domain} -> 76.76.21.21 (Vercel)`);

    if (dryRun) {
      console.log(`[DRY RUN] Would set A record for ${domain.domain}`);
      await insertLog("warn", `[DRY RUN] Would set A record for ${domain.domain}`);
      continue;
    }

    try {
      await setVercelARecord(domain.domain);

      await updateDomain(domain.domain, {
        vercel_nameservers_set: true, // Reusing this field to mean "DNS configured"
        last_error: null,
      });

      console.log(`A record set: ${domain.domain}`);
      await insertLog(
        "success",
        `DNS configured for ${domain.domain}. Site should be live within minutes.`
      );
      result.nameserversUpdated++;
      result.details.nameserversSet.push(domain.domain);

      // Send deployment notification
      if (isNotificationsEnabled()) {
        try {
          await notifyDomainDeployed(domain.domain, domain.track_name, domain.cost_usd);
        } catch (notifyErr) {
          console.error("Failed to send deployment notification:", notifyErr);
          // Don't fail sync due to notification error
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await logError("sync/setVercelARecord", error, { domain: domain.domain });
      await updateDomain(domain.domain, { last_error: message });
      result.errors.push(`DNS setup ${domain.domain}: ${message}`);
    }
  }
}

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
    await insertLog("warn", "Sync request rejected - another sync in progress");
    return NextResponse.json({ error: "Sync already in progress", lockId }, { status: 409 });
  }

  // Early exit check: skip sync if no playlist changes and no pending domain work
  // This reduces GitHub Actions usage by ~80% when playlist is unchanged
  try {
    const [currentSnapshotId, syncState, needsVercelSetup, needsVerification, needsNameservers] =
      await Promise.all([
        getPlaylistSnapshotId(),
        getSyncState(),
        getDomainsNeedingVercelSetup(),
        getDomainsNeedingVerification(),
        getDomainsNeedingNameservers(),
      ]);

    const pendingDomainWork =
      needsVercelSetup.length + needsVerification.length + needsNameservers.length;
    const playlistChanged = currentSnapshotId !== syncState?.last_snapshot_id;

    if (!playlistChanged && pendingDomainWork === 0) {
      await releaseSyncLock(lockId);
      await insertLog("info", "No changes detected, skipping sync");
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: "No playlist changes and no pending domain work",
        timestamp: new Date().toISOString(),
      });
    }

    console.log(
      `Sync check: playlistChanged=${playlistChanged}, pendingDomainWork=${pendingDomainWork}`
    );
  } catch (earlyCheckError) {
    // If early check fails, continue with full sync
    console.warn("Early exit check failed, continuing with full sync:", earlyCheckError);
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

    await insertLog("info", "Sync initiated. Acquiring system lock...", { lockId });
    await insertLog("info", `Mode: ${result.dryRun ? "DRY RUN" : "LIVE"}`);

    // Get playlist tracks AND snapshot_id in one efficient operation (Issue #78)
    // This reduces Spotify API calls from 3+ to 2+ (snapshot_id comes free with first page)
    await insertLog("info", "Fetching Spotify playlist...");
    const { tracks, snapshotId } = await getAllPlaylistTracksWithSnapshot();
    console.log(`Fetched ${tracks.length} tracks from playlist`);

    // Track playlist changes over time (Issue #175)
    const oldTracks = await getPlaylistFromCache();
    const playlistChanges = detectPlaylistChanges(oldTracks, tracks);
    if (playlistChanges.length > 0) {
      await recordPlaylistHistory(playlistChanges, snapshotId || "unknown");
      const added = playlistChanges.filter((c) => c.action === "added").length;
      const removed = playlistChanges.filter((c) => c.action === "removed").length;
      await insertLog("info", `Playlist changes: ${added} added, ${removed} removed`);
      console.log(`Playlist changes: ${added} added, ${removed} removed`);
    }

    // Cache tracks to Supabase (Issue #78 - prevents rate limiting for user-facing endpoints)
    await upsertPlaylistCache(tracks, snapshotId);
    await insertLog("info", `Cached ${tracks.length} tracks to Supabase`);

    // Phase A: Process ONLY the single most recent track (if not already processed)
    await processMostRecentTrack(tracks, result);

    // Phase B: Vercel integration for any pending domains
    await setupVercelDomains(result);

    // Update sync state timestamp (snapshotId already fetched above)
    await updateSyncState(snapshotId);

    console.log("Sync completed");
    console.log(`Registered: ${result.domainsRegistered}`);
    console.log(`Added to Vercel: ${result.domainsAddedToVercel}`);
    console.log(`Verified: ${result.domainsVerified}`);
    console.log(`Nameservers updated: ${result.nameserversUpdated}`);
    console.log(`Errors: ${result.errors.length}`);

    if (result.errors.length > 0) {
      result.success = false;
      await insertLog("warn", `Sync completed with ${result.errors.length} error(s)`, {
        errors: result.errors,
      });
    } else {
      await insertLog("success", "Sync completed successfully", {
        registered: result.domainsRegistered,
        addedToVercel: result.domainsAddedToVercel,
        verified: result.domainsVerified,
        dnsConfigured: result.nameserversUpdated,
      });
    }

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logError("POST /api/sync", error, { lockId });

    result.success = false;
    result.errors.push(message);

    return NextResponse.json(result, { status: 500 });
  } finally {
    // Always release the lock when done
    await releaseSyncLock(lockId);
    await insertLog("info", "System lock released. Sync cycle complete.");
  }
}

// Also support GET for manual testing
export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    message: "Use POST to trigger sync",
    dryRun: isDryRun(),
    budgetLimits: getBudgetLimits(),
  });
}
