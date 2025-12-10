/**
 * Complete Vercel setup for pending domains
 * Run with: npx tsx scripts/complete-vercel-setup.ts
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import {
  getDomainsNeedingVercelSetup,
  getDomainsNeedingVerification,
  getDomainsNeedingNameservers,
  updateDomain,
} from "../src/lib/supabase";
import {
  addDomainToProject,
  verifyDomain,
  parseVerificationInfo,
  VERCEL_NAMESERVERS,
} from "../src/lib/vercel";
import { addDnsRecord, changeNameServers } from "../src/lib/namesilo";

async function main() {
  console.log("=".repeat(60));
  console.log("Complete Vercel Setup for Pending Domains");
  console.log("=".repeat(60));

  // Step 1: Add domains to Vercel
  const needingSetup = await getDomainsNeedingVercelSetup();
  console.log(`\n1. Domains needing Vercel setup: ${needingSetup.length}`);

  for (const domain of needingSetup) {
    console.log(`   Adding ${domain.domain} to Vercel...`);
    try {
      const result = await addDomainToProject(domain.domain);
      const verificationInfo = parseVerificationInfo(result);

      if (verificationInfo && !result.verified) {
        console.log(`   Adding TXT record: ${verificationInfo.host}`);
        await addDnsRecord(domain.domain, "TXT", verificationInfo.host, verificationInfo.value);
      }

      await updateDomain(domain.domain, {
        vercel_domain_added: true,
        vercel_verified: result.verified,
        verification_txt_host: verificationInfo?.host || null,
        verification_txt_value: verificationInfo?.value || null,
      });
      console.log(`   ✓ Added to Vercel (verified: ${result.verified})`);
    } catch (error) {
      console.log(`   ✗ Error: ${error}`);
    }
  }

  // Step 2: Verify domains
  const needingVerification = await getDomainsNeedingVerification();
  console.log(`\n2. Domains needing verification: ${needingVerification.length}`);

  for (const domain of needingVerification) {
    console.log(`   Verifying ${domain.domain}...`);
    try {
      const result = await verifyDomain(domain.domain);
      await updateDomain(domain.domain, {
        vercel_verified: result.verified,
        verification_attempts: domain.verification_attempts + 1,
      });
      console.log(`   ${result.verified ? "✓ Verified!" : "⏳ Not yet verified (DNS propagating)"}`);
    } catch (error) {
      console.log(`   ✗ Error: ${error}`);
    }
  }

  // Step 3: Update nameservers
  const needingNameservers = await getDomainsNeedingNameservers();
  console.log(`\n3. Domains needing nameserver update: ${needingNameservers.length}`);

  for (const domain of needingNameservers) {
    console.log(`   Updating nameservers for ${domain.domain}...`);
    try {
      await changeNameServers(domain.domain, VERCEL_NAMESERVERS);
      await updateDomain(domain.domain, { vercel_nameservers_set: true });
      console.log(`   ✓ Nameservers updated to Vercel`);
    } catch (error) {
      console.log(`   ✗ Error: ${error}`);
    }
  }

  console.log("\n" + "=".repeat(60));
  console.log("Done! Run again in a few minutes if domains are still pending.");
  console.log("=".repeat(60));
}

main().catch(console.error);
