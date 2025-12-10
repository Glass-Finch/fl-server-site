/**
 * Debug script for domain generation
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { generateDomainCandidates, normalizeTrackName } from "../src/lib/domain-generator";
import { checkAvailability, findAvailableDomain } from "../src/lib/namesilo";

async function main() {
  const trackName = "Hey Baby, Here's That Song You Wanted";
  console.log("Track name:", trackName);
  console.log("Normalized:", normalizeTrackName(trackName));

  const candidates = generateDomainCandidates(trackName);
  console.log("\nGenerated candidates:");
  candidates.slice(0, 20).forEach((c, i) => console.log(`  ${i + 1}. ${c}`));

  console.log("\nChecking availability of first 10 candidates...");
  const result = await checkAvailability(candidates.slice(0, 10));

  console.log("\nAvailable domains:");
  result.available.forEach(d => {
    console.log(`  ${d.domain} - $${d.price} (premium: ${d.premium})`);
  });

  console.log("\nUnavailable domains:");
  result.unavailable.forEach(d => console.log(`  ${d}`));

  console.log("\nTrying findAvailableDomain with $5 max:");
  const found = await findAvailableDomain(candidates, 5);
  if (found) {
    console.log(`Found: ${found.domain} at $${found.price}`);
  } else {
    console.log("No domain found under $5");
  }
}

main().catch(console.error);
