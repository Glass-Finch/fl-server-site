/**
 * Debug script to check Spotify track order
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { getAllPlaylistTracks } from "../src/lib/spotify";
import { getAllProcessedTrackIds } from "../src/lib/supabase";

async function main() {
  const tracks = await getAllPlaylistTracks();
  const processedIds = await getAllProcessedTrackIds();

  console.log("Most recent 10 tracks (should be sorted by added_at DESC):");
  console.log("============================================================");
  tracks.slice(0, 10).forEach((t, i) => {
    const processed = processedIds.has(t.track?.id || "") ? "✓ DONE" : "  NEW ";
    console.log(`${i + 1}. [${processed}] ${t.added_at} - "${t.track?.name}"`);
  });

  console.log("\n\nUnprocessed tracks (first 5):");
  console.log("==============================");
  const unprocessed = tracks.filter((t) => t.track && !processedIds.has(t.track.id));
  unprocessed.slice(0, 5).forEach((t, i) => {
    console.log(`${i + 1}. ${t.added_at} - "${t.track?.name}"`);
  });

  console.log(`\n\nTotal tracks: ${tracks.length}`);
  console.log(`Processed: ${processedIds.size}`);
  console.log(`Unprocessed: ${unprocessed.length}`);
}

main().catch(console.error);
