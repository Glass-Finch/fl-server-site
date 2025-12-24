/**
 * Test script for Namecheap API connection
 * Run with: npx tsx scripts/test-namecheap.ts
 */

import "dotenv/config";
import { listOwnedDomains } from "../src/lib/namecheap";

async function main() {
  console.log("Testing Namecheap API connection...\n");

  console.log("Environment check:");
  console.log("  NAMECHEAP_API_KEY:", process.env.NAMECHEAP_API_KEY ? "✓ Set" : "✗ Missing");
  console.log("  NAMECHEAP_API_USER:", process.env.NAMECHEAP_API_USER ? "✓ Set" : "✗ Missing");
  const proxyUrl = process.env.FIXIE_URL || process.env.STATIC_IP_PROXY_URL;
  console.log("  Proxy URL:", proxyUrl ? "✓ Set (via " + (process.env.FIXIE_URL ? "FIXIE_URL" : "STATIC_IP_PROXY_URL") + ")" : "✗ Missing (will use direct connection)");
  console.log("  NAMECHEAP_CLIENT_IP:", process.env.NAMECHEAP_CLIENT_IP || "(not set)");
  console.log("");

  try {
    console.log("Fetching domains from Namecheap...");
    const domains = await listOwnedDomains();

    console.log(`\nFound ${domains.length} domain(s):\n`);

    for (const d of domains) {
      console.log(`  ${d.domain}`);
      console.log(`    Created: ${d.created}`);
      console.log(`    Expires: ${d.expires}`);
      console.log(`    AutoRenew: ${d.autoRenew}`);
      console.log("");
    }

    console.log("✓ Namecheap API connection successful!");
  } catch (error) {
    console.error("✗ Namecheap API error:", error);
    process.exit(1);
  }
}

main();
