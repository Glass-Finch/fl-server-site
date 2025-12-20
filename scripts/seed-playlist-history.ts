/**
 * One-time script to seed playlist_history with current playlist state
 *
 * Run after migration: npx tsx scripts/seed-playlist-history.ts
 *
 * This records all current tracks as "added" to establish initial history baseline.
 */

import {
  getPlaylistFromCache,
  detectPlaylistChanges,
  recordPlaylistHistory,
} from "../src/lib/supabase";

async function seed() {
  console.log("Fetching current playlist from cache...");
  const tracks = await getPlaylistFromCache();

  if (tracks.length === 0) {
    console.log("No tracks in cache. Run sync first to populate the cache.");
    console.log("  npx tsx scripts/test-connections.ts");
    console.log("  OR trigger a sync via the API");
    return;
  }

  console.log(`Found ${tracks.length} tracks.`);
  console.log("Recording as initial state (all tracks will be marked as 'added')...");

  // Treat empty array as "old" state, current tracks as "new"
  // This records all tracks as "added" at this point in time
  const changes = detectPlaylistChanges([], tracks);

  if (changes.length === 0) {
    console.log("No valid tracks to seed (all tracks may have null track field).");
    return;
  }

  await recordPlaylistHistory(changes, "initial-seed");

  console.log(`✓ Seeded ${changes.length} history entries.`);
  console.log("  Check the playlist_history table in Supabase to verify.");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
