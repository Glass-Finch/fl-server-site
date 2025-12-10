#!/usr/bin/env npx tsx
/**
 * List all registered domains
 *
 * Usage: npx tsx scripts/list-domains.ts [--json]
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

// Load .env.local
config({ path: ".env.local" });

interface Domain {
  domain: string;
  track_name: string;
  cost_usd: number;
  disabled: boolean;
  redirect_to: string | null;
  vercel_domain_added: boolean;
  vercel_verified: boolean;
  vercel_nameservers_set: boolean;
  last_error: string | null;
  created_at: string;
}

async function main() {
  const jsonOutput = process.argv.includes("--json");

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: domains, error } = await supabase
    .from("domains")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Failed to fetch domains:", error.message);
    process.exit(1);
  }

  if (!domains || domains.length === 0) {
    console.log("No domains registered yet.");
    return;
  }

  if (jsonOutput) {
    console.log(JSON.stringify(domains, null, 2));
    return;
  }

  console.log(`\nRegistered Domains (${domains.length}):\n`);
  console.log("─".repeat(100));

  for (const d of domains as Domain[]) {
    const status: string[] = [];

    if (d.disabled) status.push("DISABLED");
    if (d.redirect_to) status.push(`REDIRECT→${d.redirect_to}`);
    if (!d.vercel_domain_added) status.push("⏳ Vercel pending");
    else if (!d.vercel_verified) status.push("⏳ Verification pending");
    else if (!d.vercel_nameservers_set) status.push("⏳ NS pending");
    else status.push("✓ Active");

    if (d.last_error) status.push(`⚠ ${d.last_error}`);

    const date = new Date(d.created_at).toLocaleDateString();

    console.log(`${d.domain}`);
    console.log(`  Track: "${d.track_name}"`);
    console.log(`  Cost: $${d.cost_usd} | Created: ${date}`);
    console.log(`  Status: ${status.join(" | ")}`);
    console.log("");
  }

  // Summary
  const active = domains.filter(
    (d: Domain) => d.vercel_nameservers_set && !d.disabled
  ).length;
  const pending = domains.filter((d: Domain) => !d.vercel_nameservers_set).length;
  const disabled = domains.filter((d: Domain) => d.disabled).length;
  const totalCost = domains.reduce((sum: number, d: Domain) => sum + d.cost_usd, 0);

  console.log("─".repeat(100));
  console.log(`Summary: ${active} active, ${pending} pending, ${disabled} disabled`);
  console.log(`Total cost: $${totalCost.toFixed(2)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
