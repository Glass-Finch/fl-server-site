/**
 * Supabase Client and Database Operations
 *
 * Required env vars:
 * - SUPABASE_URL
 * - SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { PlaylistTrack } from "./spotify";

// Types for our database tables
export type Registrar = "namesilo" | "namecheap";

export interface Domain {
  id: string;
  domain: string;
  label: string;
  tld: string;
  cost_usd: number;
  registrar: Registrar;
  track_id: string;
  track_name: string;
  disabled: boolean;
  redirect_to: string | null;
  vercel_domain_added: boolean;
  vercel_verified: boolean;
  vercel_nameservers_set: boolean;
  verification_txt_host: string | null;
  verification_txt_value: string | null;
  verification_attempts: number;
  last_error: string | null;
  created_at: string;
}

export interface SyncState {
  id: number;
  last_sync_at: string | null;
  last_snapshot_id: string | null;
  last_track_added_at: string | null;
}

export interface DailySpend {
  date: string;
  total_cost_usd: number;
  domain_count: number;
}

// Singleton client
let supabase: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (supabase) return supabase;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  supabase = createClient(url, key);
  return supabase;
}

let uncachedSupabase: SupabaseClient | null = null;

/**
 * A client whose reads never go through Next.js's fetch cache.
 * supabase-js reads are plain GET fetches, and a cached read of spotify_tokens
 * keeps handing back a refresh token that has since been replaced (Issue #226).
 */
function getUncachedSupabaseClient(): SupabaseClient {
  if (uncachedSupabase) {
    return uncachedSupabase;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  uncachedSupabase = createClient(url, key, {
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
  return uncachedSupabase;
}

/**
 * Extract error message from any thrown value
 * Handles Error instances, objects with message property, and other types
 */
function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  if (typeof err === "string") {
    return err;
  }
  return "Unknown error";
}

// -----------------------------------------------------------------------------
// Domain operations
// -----------------------------------------------------------------------------

export async function getDomainByTrackId(trackId: string): Promise<Domain | null> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("domains").select("*").eq("track_id", trackId).single();

  if (error && error.code !== "PGRST116") {
    // PGRST116 = no rows returned
    throw error;
  }
  return data;
}

export async function getAllProcessedTrackIds(): Promise<Set<string>> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("domains").select("track_id");

  if (error) throw error;
  return new Set(data?.map((d) => d.track_id) || []);
}

export async function insertDomain(domain: Omit<Domain, "id" | "created_at">): Promise<Domain> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("domains").insert(domain).select().single();

  if (error) throw error;
  return data;
}

export async function updateDomain(domainName: string, updates: Partial<Domain>): Promise<Domain> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("domains")
    .update(updates)
    .eq("domain", domainName)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getDomainsNeedingVercelSetup(): Promise<Domain[]> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("domains").select("*").eq("vercel_domain_added", false);

  if (error) throw error;
  return data || [];
}

export async function getDomainsNeedingVerification(): Promise<Domain[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("domains")
    .select("*")
    .eq("vercel_domain_added", true)
    .eq("vercel_verified", false)
    .lt("verification_attempts", 10); // Max 10 attempts

  if (error) throw error;
  /* v8 ignore next -- @preserve Defensive: Supabase returns empty array, not null */
  return data || [];
}

export async function getDomainsNeedingNameservers(): Promise<Domain[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("domains")
    .select("*")
    .eq("vercel_verified", true)
    .eq("vercel_nameservers_set", false);

  if (error) throw error;
  /* v8 ignore next -- @preserve Defensive: Supabase returns empty array, not null */
  return data || [];
}

export async function getAllDomains(): Promise<Domain[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("domains")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function getDomainByName(domainName: string): Promise<Domain | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("domains")
    .select("*")
    .eq("domain", domainName)
    .single();

  if (error && error.code !== "PGRST116") {
    throw error;
  }
  return data;
}

// -----------------------------------------------------------------------------
// Sync state operations
// -----------------------------------------------------------------------------

export async function getSyncState(): Promise<SyncState | null> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("sync_state").select("*").eq("id", 1).single();

  if (error && error.code !== "PGRST116") {
    throw error;
  }
  return data;
}

export async function updateSyncState(
  snapshotId: string | null,
  lastTrackAddedAt?: string | null
): Promise<void> {
  const client = getSupabaseClient();

  const updates: Record<string, unknown> = {
    id: 1,
    last_sync_at: new Date().toISOString(),
    last_snapshot_id: snapshotId,
  };

  // Only update last_track_added_at if provided
  if (lastTrackAddedAt !== undefined) {
    updates.last_track_added_at = lastTrackAddedAt;
  }

  const { error } = await client.from("sync_state").upsert(updates).eq("id", 1);

  if (error) throw error;
}

// -----------------------------------------------------------------------------
// Daily spend operations
// -----------------------------------------------------------------------------

export async function getTodaySpend(): Promise<DailySpend> {
  const client = getSupabaseClient();
  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

  const { data, error } = await client.from("daily_spend").select("*").eq("date", today).single();

  if (error && error.code !== "PGRST116") {
    throw error;
  }

  return data || { date: today, total_cost_usd: 0, domain_count: 0 };
}

export async function incrementDailySpend(cost: number): Promise<void> {
  const client = getSupabaseClient();
  const today = new Date().toISOString().split("T")[0];

  // Try to update existing row
  const { data: existing } = await client
    .from("daily_spend")
    .select("*")
    .eq("date", today)
    .single();

  if (existing) {
    const { error } = await client
      .from("daily_spend")
      .update({
        total_cost_usd: existing.total_cost_usd + cost,
        domain_count: existing.domain_count + 1,
      })
      .eq("date", today);

    if (error) throw error;
  } else {
    const { error } = await client.from("daily_spend").insert({
      date: today,
      total_cost_usd: cost,
      domain_count: 1,
    });

    if (error) throw error;
  }
}

// -----------------------------------------------------------------------------
// Sync lock operations (prevents concurrent sync processes)
// -----------------------------------------------------------------------------

const LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

export interface SyncLock {
  id: string;
  locked_at: string | null;
  locked_by: string | null;
}

/**
 * Attempt to acquire the sync lock.
 * Returns true if lock acquired, false if another sync is in progress.
 * Lock expires after 5 minutes to handle crashed processes.
 */
export async function acquireSyncLock(lockId: string): Promise<boolean> {
  const client = getSupabaseClient();
  const now = new Date();

  // First, check if lock exists and is expired
  const { data: existing } = await client.from("sync_locks").select("*").eq("id", "sync").single();

  if (existing?.locked_at) {
    const lockedAt = new Date(existing.locked_at);
    const elapsed = now.getTime() - lockedAt.getTime();

    // If lock is still valid (not expired), reject
    if (elapsed < LOCK_TIMEOUT_MS) {
      console.log(`Sync lock held by ${existing.locked_by} since ${existing.locked_at}`);
      return false;
    }
    // Lock expired, we can take it
    console.log(`Sync lock expired (held by ${existing.locked_by}), acquiring...`);
  }

  // Try to acquire the lock
  const { error } = await client.from("sync_locks").upsert({
    id: "sync",
    locked_at: now.toISOString(),
    locked_by: lockId,
  });

  if (error) {
    console.error("Failed to acquire sync lock:", error);
    return false;
  }

  console.log(`Sync lock acquired by ${lockId}`);
  return true;
}

/**
 * Release the sync lock.
 */
export async function releaseSyncLock(lockId: string): Promise<void> {
  const client = getSupabaseClient();

  const { error } = await client
    .from("sync_locks")
    .update({
      locked_at: null,
      locked_by: null,
    })
    .eq("id", "sync")
    .eq("locked_by", lockId); // Only release if we own the lock

  if (error) {
    console.error("Failed to release sync lock:", error);
  } else {
    console.log(`Sync lock released by ${lockId}`);
  }
}

// -----------------------------------------------------------------------------
// Sync log operations (for real-time dashboard logging)
// -----------------------------------------------------------------------------

export type LogLevel = "info" | "warn" | "error" | "success";

export interface SyncLog {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
  metadata: Record<string, unknown>;
}

/**
 * Insert a log entry into the sync_logs table
 */
export async function insertLog(
  level: LogLevel,
  message: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const client = getSupabaseClient();

  const { error } = await client.from("sync_logs").insert({
    level,
    message,
    metadata,
  });

  if (error) {
    // Don't throw - logging failures shouldn't break sync
    console.error("Failed to insert log:", error);
  }
}

/**
 * Get recent logs from the sync_logs table
 */
export async function getRecentLogs(limit: number = 50): Promise<SyncLog[]> {
  const client = getSupabaseClient();

  const { data, error } = await client
    .from("sync_logs")
    .select("*")
    .order("timestamp", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("Failed to fetch logs:", error);
    return [];
  }

  // Return in chronological order (oldest first)
  return (data || []).reverse();
}

// -----------------------------------------------------------------------------
// Playlist cache operations (Issue #78 - avoid Spotify rate limiting)
// -----------------------------------------------------------------------------

// Re-export PlaylistTrack as CachedTrack for backward compatibility
// This avoids type duplication - CachedTrack is identical to PlaylistTrack
export type CachedTrack = PlaylistTrack;

/**
 * Validate that a track object has the expected shape
 * Guards against corrupted cache data causing runtime errors
 */
function isValidPlaylistTrack(t: unknown): t is PlaylistTrack {
  // Must be a non-null object
  if (t === null || typeof t !== "object") return false;

  const obj = t as Record<string, unknown>;

  // Must have added_at as a string
  if (typeof obj.added_at !== "string") return false;

  // track can be null (for local files) - that's valid
  if (obj.track === null) return true;

  // If track is not null, it must be an object
  if (typeof obj.track !== "object") return false;

  // Track object must have a string id
  const track = obj.track as Record<string, unknown>;
  if (typeof track.id !== "string") return false;

  return true;
}

/**
 * Get cached playlist tracks from Supabase
 * Returns empty array if cache doesn't exist (PGRST116)
 * Throws on other database errors so callers know something is wrong
 */
export async function getPlaylistFromCache(): Promise<PlaylistTrack[]> {
  const client = getSupabaseClient();

  const { data, error } = await client
    .from("playlist_cache")
    .select("*")
    .eq("id", "current")
    .single();

  if (error) {
    // PGRST116 = no rows returned (cache empty - expected state)
    if (error.code === "PGRST116") {
      return [];
    }
    // Any other error should propagate so callers know something's wrong
    console.error("Failed to fetch playlist cache:", error);
    throw error;
  }

  // Validate cache data shape before returning
  const tracks = data?.tracks;
  if (!Array.isArray(tracks)) {
    return [];
  }

  // Filter out any corrupted entries
  return tracks.filter(isValidPlaylistTrack);
}

/**
 * Update the cached playlist tracks in Supabase
 * Called by sync job after fetching from Spotify
 */
export async function upsertPlaylistCache(
  tracks: PlaylistTrack[],
  snapshotId: string | null
): Promise<void> {
  const client = getSupabaseClient();

  const { error } = await client.from("playlist_cache").upsert({
    id: "current",
    tracks: tracks,
    snapshot_id: snapshotId,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error("Failed to update playlist cache:", error);
    throw error;
  }
}

// -----------------------------------------------------------------------------
// Domain management operations (shared by CLI scripts and API endpoints)
// -----------------------------------------------------------------------------

export interface DomainManagementResult {
  success: boolean;
  domain?: Domain;
  error?: string;
  previousState?: Partial<Domain>;
}

/**
 * Disable a domain (blocks access with 404)
 * Used by: CLI scripts/disable-domain.ts, API /api/domains/[domain]/disable
 */
export async function disableDomain(domainName: string): Promise<DomainManagementResult> {
  const existing = await getDomainByName(domainName);

  if (!existing) {
    return { success: false, error: `Domain not found: ${domainName}` };
  }

  try {
    const updated = await updateDomain(domainName, { disabled: true });
    await insertLog("info", `Domain disabled: ${domainName}`, {
      domain: domainName,
      previousDisabled: existing.disabled,
    });
    return {
      success: true,
      domain: updated,
      previousState: { disabled: existing.disabled },
    };
  } catch (err) {
    return { success: false, error: getErrorMessage(err) };
  }
}

/**
 * Enable a domain (restores access, clears redirect)
 * Used by: CLI scripts/enable-domain.ts, API /api/domains/[domain]/disable
 */
export async function enableDomain(domainName: string): Promise<DomainManagementResult> {
  const existing = await getDomainByName(domainName);

  if (!existing) {
    return { success: false, error: `Domain not found: ${domainName}` };
  }

  try {
    const updated = await updateDomain(domainName, {
      disabled: false,
      redirect_to: null,
    });
    await insertLog("info", `Domain enabled: ${domainName}`, {
      domain: domainName,
      previousDisabled: existing.disabled,
      previousRedirect: existing.redirect_to,
    });
    return {
      success: true,
      domain: updated,
      previousState: {
        disabled: existing.disabled,
        redirect_to: existing.redirect_to,
      },
    };
  } catch (err) {
    return { success: false, error: getErrorMessage(err) };
  }
}

/**
 * Set a redirect URL for a domain
 * Used by: CLI scripts/redirect-domain.ts, API /api/domains/[domain]/redirect
 */
export async function setDomainRedirect(
  domainName: string,
  redirectUrl: string | null
): Promise<DomainManagementResult> {
  const existing = await getDomainByName(domainName);

  if (!existing) {
    return { success: false, error: `Domain not found: ${domainName}` };
  }

  // Validate URL if provided
  if (redirectUrl) {
    try {
      new URL(redirectUrl);
    } catch {
      return { success: false, error: `Invalid URL: ${redirectUrl}` };
    }
  }

  try {
    const updated = await updateDomain(domainName, { redirect_to: redirectUrl });
    await insertLog("info", `Domain redirect ${redirectUrl ? "set" : "cleared"}: ${domainName}`, {
      domain: domainName,
      redirectTo: redirectUrl,
      previousRedirect: existing.redirect_to,
    });
    return {
      success: true,
      domain: updated,
      previousState: { redirect_to: existing.redirect_to },
    };
  } catch (err) {
    return { success: false, error: getErrorMessage(err) };
  }
}

/**
 * Remove a domain from the system (keeps in NameSilo, removes from DB)
 * Used by: API /api/domains/[domain]/remove
 */
export async function removeDomain(domainName: string): Promise<DomainManagementResult> {
  const existing = await getDomainByName(domainName);

  if (!existing) {
    return { success: false, error: `Domain not found: ${domainName}` };
  }

  try {
    const client = getSupabaseClient();
    const { error } = await client.from("domains").delete().eq("domain", domainName);

    if (error) throw error;

    await insertLog("warn", `Domain removed from system: ${domainName}`, {
      domain: domainName,
      trackName: existing.track_name,
    });
    return {
      success: true,
      domain: existing,
      previousState: existing,
    };
  } catch (err) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// -----------------------------------------------------------------------------
// Spotify token storage (Issue #81 - automatic token rotation)
// -----------------------------------------------------------------------------

export interface SpotifyTokens {
  access_token: string;
  refresh_token: string;
  token_expires_at: string;
}

/**
 * Get Spotify tokens from database
 * Returns null if no tokens stored (first-time setup)
 */
export async function getSpotifyTokens(): Promise<SpotifyTokens | null> {
  const client = getUncachedSupabaseClient();

  const { data, error } = await client
    .from("spotify_tokens")
    .select("access_token, refresh_token, token_expires_at")
    .eq("id", "singleton")
    .single();

  if (error) {
    // PGRST116 = no rows returned (tokens not yet stored)
    if (error.code === "PGRST116") {
      return null;
    }
    console.error("Failed to fetch Spotify tokens:", error);
    throw error;
  }

  return data;
}

/**
 * Save Spotify tokens to database
 * Handles both initial storage and token rotation
 */
export async function saveSpotifyTokens(tokens: SpotifyTokens): Promise<void> {
  const client = getUncachedSupabaseClient();

  const { error } = await client.from("spotify_tokens").upsert({
    id: "singleton",
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: tokens.token_expires_at,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error("Failed to save Spotify tokens:", error);
    throw error;
  }
}

// -----------------------------------------------------------------------------
// Playlist history operations (Issue #175 - track additions/removals over time)
// -----------------------------------------------------------------------------

export interface PlaylistChange {
  trackId: string;
  trackName: string;
  artist: string;
  action: "added" | "removed";
  position: number;
}

/**
 * Compare two playlist snapshots and return changes (additions/removals)
 * Pure function - no database calls
 */
export function detectPlaylistChanges(
  oldTracks: PlaylistTrack[],
  newTracks: PlaylistTrack[]
): PlaylistChange[] {
  const changes: PlaylistChange[] = [];

  const oldTrackIds = new Set(oldTracks.map((t) => t.track?.id).filter(Boolean));
  const newTrackIds = new Set(newTracks.map((t) => t.track?.id).filter(Boolean));

  // Find additions (in new but not in old)
  newTracks.forEach((t, index) => {
    if (t.track && !oldTrackIds.has(t.track.id)) {
      changes.push({
        trackId: t.track.id,
        trackName: t.track.name,
        artist: t.track.artists.map((a) => a.name).join(", "),
        action: "added",
        position: index,
      });
    }
  });

  // Find removals (in old but not in new)
  oldTracks.forEach((t, index) => {
    if (t.track && !newTrackIds.has(t.track.id)) {
      changes.push({
        trackId: t.track.id,
        trackName: t.track.name,
        artist: t.track.artists.map((a) => a.name).join(", "),
        action: "removed",
        position: index,
      });
    }
  });

  return changes;
}

/**
 * Record playlist changes to the playlist_history table
 */
export async function recordPlaylistHistory(
  changes: PlaylistChange[],
  snapshotId: string
): Promise<void> {
  if (changes.length === 0) return;

  const client = getSupabaseClient();
  const rows = changes.map((c) => ({
    track_id: c.trackId,
    track_name: c.trackName,
    artist: c.artist,
    action: c.action,
    snapshot_id: snapshotId,
    position: c.position,
  }));

  const { error } = await client.from("playlist_history").insert(rows);
  if (error) {
    throw new Error(`Failed to record playlist history: ${error.message}`);
  }
}

/**
 * Get recent playlist history entries
 */
export async function getPlaylistHistory(limit = 50): Promise<
  Array<{
    trackId: string;
    trackName: string;
    artist: string;
    action: string;
    occurredAt: string;
  }>
> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("playlist_history")
    .select("track_id, track_name, artist, action, occurred_at")
    .order("occurred_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to get playlist history: ${error.message}`);
  }

  return (data || []).map((row) => ({
    trackId: row.track_id,
    trackName: row.track_name,
    artist: row.artist,
    action: row.action,
    occurredAt: row.occurred_at,
  }));
}
