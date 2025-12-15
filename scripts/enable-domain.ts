#!/usr/bin/env npx tsx
/**
 * Enable a domain (and clear any redirect)
 *
 * Usage: npx tsx scripts/enable-domain.ts <domain>
 *
 * Example: npx tsx scripts/enable-domain.ts happy.online
 */

import { config } from "dotenv";
import { enableDomain } from "../src/lib/supabase";

// Load .env.local
config({ path: ".env.local" });

async function main() {
  const domain = process.argv[2];

  if (!domain) {
    console.error("Usage: npx tsx scripts/enable-domain.ts <domain>");
    console.error("Example: npx tsx scripts/enable-domain.ts happy.online");
    process.exit(1);
  }

  const result = await enableDomain(domain);

  if (!result.success) {
    console.error(result.error);
    process.exit(1);
  }

  console.log(`Enabled domain: ${domain}`);
  console.log(`Previous state: disabled=${result.previousState?.disabled}, redirect_to=${result.previousState?.redirect_to}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
