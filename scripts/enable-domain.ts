#!/usr/bin/env npx tsx
/**
 * Enable a domain (and clear any redirect)
 *
 * Usage: npx tsx scripts/enable-domain.ts <domain>
 *
 * Example: npx tsx scripts/enable-domain.ts happy.online
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

// Load .env.local
config({ path: ".env.local" });

async function main() {
  const domain = process.argv[2];

  if (!domain) {
    console.error("Usage: npx tsx scripts/enable-domain.ts <domain>");
    console.error("Example: npx tsx scripts/enable-domain.ts happy.online");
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
    .update({ disabled: false, redirect_to: null })
    .eq("domain", domain);

  if (updateError) {
    console.error("Failed to update domain:", updateError.message);
    process.exit(1);
  }

  console.log(`Enabled domain: ${domain}`);
  console.log(`Previous state: disabled=${existing.disabled}, redirect_to=${existing.redirect_to}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
