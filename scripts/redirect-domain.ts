#!/usr/bin/env npx tsx
/**
 * Set a redirect URL for a domain
 *
 * Usage: npx tsx scripts/redirect-domain.ts <domain> <url>
 *
 * Example: npx tsx scripts/redirect-domain.ts happy.online "https://example.com"
 */

import { config } from "dotenv";
import { setDomainRedirect } from "../src/lib/supabase";

// Load .env.local
config({ path: ".env.local" });

async function main() {
  const domain = process.argv[2];
  const redirectUrl = process.argv[3];

  if (!domain || !redirectUrl) {
    console.error("Usage: npx tsx scripts/redirect-domain.ts <domain> <url>");
    console.error('Example: npx tsx scripts/redirect-domain.ts happy.online "https://example.com"');
    process.exit(1);
  }

  const result = await setDomainRedirect(domain, redirectUrl);

  if (!result.success) {
    console.error(result.error);
    process.exit(1);
  }

  console.log(`Set redirect for domain: ${domain}`);
  console.log(`Redirect URL: ${redirectUrl}`);
  console.log(`Previous redirect: ${result.previousState?.redirect_to || "(none)"}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
