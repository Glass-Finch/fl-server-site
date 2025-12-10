/**
 * Test script to verify all API connections are working
 * Run with: npx tsx scripts/test-connections.ts
 */

import { config } from "dotenv";
config({ path: ".env.local" });
import { getPlaylist } from "../src/lib/spotify";
import { getSupabaseClient } from "../src/lib/supabase";
import { checkAvailability } from "../src/lib/namesilo";

async function testSpotify() {
  console.log("\n🎵 Testing Spotify connection...");
  try {
    const playlist = await getPlaylist();
    console.log(`✅ Spotify: Found playlist with ${playlist.tracks.total} tracks`);
    if (playlist.tracks.items.length > 0) {
      const firstTrack = playlist.tracks.items[0].track;
      if (firstTrack) {
        console.log(`   First track: "${firstTrack.name}" by ${firstTrack.artists.map(a => a.name).join(", ")}`);
      }
    }
    return true;
  } catch (error) {
    console.error(`❌ Spotify: ${error}`);
    return false;
  }
}

async function testSupabase() {
  console.log("\n🗄️  Testing Supabase connection...");
  try {
    // Try to read from sync_state table
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("sync_state")
      .select("*")
      .single();

    if (error) {
      // Table might not exist yet
      if (error.code === "PGRST116" || error.message.includes("does not exist")) {
        console.log("⚠️  Supabase: Connected but tables not created yet");
        console.log("   Please run supabase/schema.sql in your Supabase SQL Editor");
        return false;
      }
      throw error;
    }

    console.log("✅ Supabase: Connected and tables exist");
    console.log(`   Last sync: ${data.last_sync_at || "never"}`);
    return true;
  } catch (error) {
    console.error(`❌ Supabase: ${error}`);
    return false;
  }
}

async function testNameSilo() {
  console.log("\n🌐 Testing NameSilo connection...");
  try {
    // Check availability of a random test domain (likely unavailable, that's OK)
    const result = await checkAvailability(["test123456789.online"]);
    // If we got here without throwing, API is working
    console.log("✅ NameSilo: API connection working");
    if (result.available.length > 0) {
      console.log(`   test123456789.online: available at $${result.available[0].price}`);
    } else {
      console.log(`   test123456789.online: unavailable (expected for test domain)`);
    }
    return true;
  } catch (error) {
    console.error(`❌ NameSilo: ${error}`);
    return false;
  }
}

async function main() {
  console.log("=".repeat(60));
  console.log("Domain Roulette - Connection Test");
  console.log("=".repeat(60));

  const results = {
    spotify: await testSpotify(),
    supabase: await testSupabase(),
    namesilo: await testNameSilo(),
  };

  console.log("\n" + "=".repeat(60));
  console.log("Summary:");
  console.log("=".repeat(60));
  console.log(`Spotify:  ${results.spotify ? "✅ OK" : "❌ FAILED"}`);
  console.log(`Supabase: ${results.supabase ? "✅ OK" : "❌ FAILED"}`);
  console.log(`NameSilo: ${results.namesilo ? "✅ OK" : "❌ FAILED"}`);

  if (!results.supabase) {
    console.log("\n📋 Next step: Run supabase/schema.sql in your Supabase SQL Editor");
  }

  if (Object.values(results).every(Boolean)) {
    console.log("\n🎉 All connections working! Ready to sync.");
  }
}

main().catch(console.error);
