#!/usr/bin/env npx tsx
/**
 * Disable a domain
 *
 * Usage: npx tsx scripts/disable-domain.ts <domain>
 *
 * Example: npx tsx scripts/disable-domain.ts happy.online
 */

import { config } from "dotenv";
import { disableDomain } from "../src/lib/supabase";

// Load .env.local
config({ path: ".env.local" });

async function main() {
  const domain = process.argv[2];

  if (!domain) {
    console.error("Usage: npx tsx scripts/disable-domain.ts <domain>");
    console.error("Example: npx tsx scripts/disable-domain.ts happy.online");
    process.exit(1);
  }

  const result = await disableDomain(domain);

  if (!result.success) {
    console.error(result.error);
    process.exit(1);
  }

  console.log(`Disabled domain: ${domain}`);
  console.log(`Previous state: disabled=${result.previousState?.disabled}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
