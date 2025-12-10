#!/usr/bin/env npx tsx
/**
 * Set a redirect URL for a domain
 *
 * Usage: npx tsx scripts/redirect-domain.ts <domain> <url>
 *
 * Example: npx tsx scripts/redirect-domain.ts happy.online "https://example.com"
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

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

  // Validate URL
  try {
    new URL(redirectUrl);
  } catch {
    console.error(`Invalid URL: ${redirectUrl}`);
    process.exit(1);
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // Check if domain exists
  const { data: existing, error: fetchError } = await supabase
    .from("domains")
    .select("*")
    .eq("domain", domain)
    .single();

  if (fetchError || !existing) {
    console.error(`Domain not found: ${domain}`);
    process.exit(1);
  }

  // Update domain
  const { error: updateError } = await supabase
    .from("domains")
    .update({ redirect_to: redirectUrl })
    .eq("domain", domain);

  if (updateError) {
    console.error("Failed to update domain:", updateError.message);
    process.exit(1);
  }

  console.log(`Set redirect for domain: ${domain}`);
  console.log(`Redirect URL: ${redirectUrl}`);
  console.log(`Previous redirect: ${existing.redirect_to || "(none)"}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
