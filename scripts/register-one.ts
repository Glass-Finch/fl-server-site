/**
 * Register a single domain for testing
 * Run with: npx tsx scripts/register-one.ts
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { getAllPlaylistTracks } from "../src/lib/spotify";
import { generateDomainCandidates, parseDomain } from "../src/lib/domain-generator";
import { findAvailableDomain, registerDomain, addDnsRecord } from "../src/lib/namesilo";
import { addDomainToProject, parseVerificationInfo } from "../src/lib/vercel";
import { insertDomain, getAllProcessedTrackIds, getSupabaseClient } from "../src/lib/supabase";

async function main() {
  console.log("=".repeat(60));
  console.log("Register One Domain - Test Script");
  console.log("=".repeat(60));

  // Get most recent track (tracks are sorted by added_at DESC)
  console.log("\n1. Fetching most recent track from Spotify...");
  const tracks = await getAllPlaylistTracks();
  const processedIds = await getAllProcessedTrackIds();

  // Get the SINGLE most recent track only
  const mostRecent = tracks.find(t => t.track && t.track.id);

  if (!mostRecent || !mostRecent.track) {
    console.log("No tracks in playlist!");
    return;
  }

  const track = mostRecent.track;

  // Check if most recent track is already processed
  if (processedIds.has(track.id)) {
    console.log(`   Most recent track "${track.name}" already processed - nothing to do!`);
    console.log("=".repeat(60));
    return;
  }
  console.log(`   Track: "${track.name}" by ${track.artists.map(a => a.name).join(", ")}`);
  console.log(`   Track ID: ${track.id}`);

  // Generate domain candidates
  console.log("\n2. Generating domain candidates...");
  const candidates = generateDomainCandidates(track.name);
  console.log(`   First 5: ${candidates.slice(0, 5).join(", ")}`);

  // Find available domain
  console.log("\n3. Checking availability...");
  const available = await findAvailableDomain(candidates, 5);

  if (!available) {
    console.log("   No available domain found under $5!");
    return;
  }

  console.log(`   Found: ${available.domain} at $${available.price}`);

  // Confirm before registering
  console.log("\n4. Registering domain...");
  const registration = await registerDomain(available.domain);

  if (registration.code !== "300" && registration.code !== "301") {
    console.log(`   Registration failed: ${registration.detail}`);
    return;
  }

  console.log(`   Registered! Order amount: $${registration.order_amount}`);

  // Store in database
  console.log("\n5. Storing in database...");
  const { label, tld } = parseDomain(available.domain);

  await insertDomain({
    domain: available.domain,
    label,
    tld,
    cost_usd: available.price,
    registrar: "namesilo", // Manual registration always uses NameSilo
    track_id: track.id,
    track_name: track.name,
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

  console.log("   Stored in Supabase!");

  // Add to Vercel
  console.log("\n6. Adding to Vercel project...");
  try {
    const vercelResult = await addDomainToProject(available.domain);
    const verificationInfo = parseVerificationInfo(vercelResult);

    if (verificationInfo && !vercelResult.verified) {
      console.log(`   TXT verification required:`);
      console.log(`   Host: ${verificationInfo.host}`);
      console.log(`   Value: ${verificationInfo.value}`);

      console.log("\n7. Adding TXT record to NameSilo...");
      await addDnsRecord(
        available.domain,
        "TXT",
        verificationInfo.host,
        verificationInfo.value
      );
      console.log("   TXT record added!");
    }

    // Update database
    const supabase = getSupabaseClient();
    await supabase
      .from("domains")
      .update({
        vercel_domain_added: true,
        vercel_verified: vercelResult.verified,
        verification_txt_host: verificationInfo?.host || null,
        verification_txt_value: verificationInfo?.value || null,
      })
      .eq("domain", available.domain);

  } catch (error) {
    console.log(`   Vercel error: ${error}`);
  }

  console.log("\n" + "=".repeat(60));
  console.log("DONE!");
  console.log(`Registered: ${available.domain}`);
  console.log("=".repeat(60));
}

main().catch(console.error);
