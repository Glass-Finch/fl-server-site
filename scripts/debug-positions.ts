/**
 * Debug script to check Spotify track POSITIONS vs added_at
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { getPlaylist } from "../src/lib/spotify";

async function main() {
  // Get playlist with raw order (before our sorting)
  const playlist = await getPlaylist();

  console.log("First 10 tracks in PLAYLIST ORDER (how they appear in Spotify):");
  console.log("================================================================");
  playlist.tracks.items.slice(0, 10).forEach((item, i) => {
    console.log(`Position ${i + 1}: "${item.track?.name}" (added: ${item.added_at})`);
  });

  console.log("\n\nLast 5 tracks in playlist:");
  console.log("===========================");
  const total = playlist.tracks.items.length;
  playlist.tracks.items.slice(-5).forEach((item, i) => {
    const pos = total - 5 + i + 1;
    console.log(`Position ${pos}: "${item.track?.name}" (added: ${item.added_at})`);
  });

  console.log(`\nTotal tracks in response: ${total}`);
}

main().catch(console.error);
