/**
 * Check status of all domains and output a status report
 * Run with: npx tsx scripts/check-status.ts
 *
 * Checks:
 * 1. DNS propagation (nameservers pointing to Vercel)
 * 2. HTTP response from the domain
 * 3. Overall health status
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { getAllDomains } from "../src/lib/supabase";
import * as fs from "fs";
import * as path from "path";
import { execSync } from "child_process";

interface DomainStatus {
  domain: string;
  trackName: string;
  cost: number;
  createdAt: string;
  dbStatus: "active" | "pending" | "disabled";
  dnsStatus: "propagated" | "pending" | "error";
  nameservers: string[];
  httpStatus: number | null;
  httpOk: boolean;
  lastChecked: string;
}

interface StatusReport {
  generatedAt: string;
  totalDomains: number;
  activeCount: number;
  pendingCount: number;
  disabledCount: number;
  dnsReady: number;
  httpOk: number;
  domains: DomainStatus[];
}

async function checkDns(domain: string): Promise<{ status: "propagated" | "pending" | "error"; nameservers: string[] }> {
  try {
    const result = execSync(`dig @8.8.8.8 ${domain} NS +short 2>/dev/null`, { encoding: "utf-8", timeout: 10000 });
    const nameservers = result.trim().split("\n").filter(Boolean);

    // Check if Vercel nameservers are set
    const hasVercel = nameservers.some(ns => ns.includes("vercel-dns.com"));

    return {
      status: hasVercel ? "propagated" : (nameservers.length > 0 ? "pending" : "pending"),
      nameservers,
    };
  } catch {
    return { status: "error", nameservers: [] };
  }
}

async function checkHttp(domain: string): Promise<{ status: number | null; ok: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(`https://${domain}`, {
      method: "HEAD",
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeout);
    return { status: response.status, ok: response.ok };
  } catch {
    return { status: null, ok: false };
  }
}

async function main() {
  console.log("Checking domain status...\n");

  const domains = await getAllDomains();
  const report: StatusReport = {
    generatedAt: new Date().toISOString(),
    totalDomains: domains.length,
    activeCount: 0,
    pendingCount: 0,
    disabledCount: 0,
    dnsReady: 0,
    httpOk: 0,
    domains: [],
  };

  for (const domain of domains) {
    process.stdout.write(`Checking ${domain.domain}... `);

    // Determine DB status
    let dbStatus: "active" | "pending" | "disabled" = "pending";
    if (domain.disabled) {
      dbStatus = "disabled";
      report.disabledCount++;
    } else if (domain.vercel_domain_added && domain.vercel_verified && domain.vercel_nameservers_set) {
      dbStatus = "active";
      report.activeCount++;
    } else {
      report.pendingCount++;
    }

    // Check DNS
    const dns = await checkDns(domain.domain);
    if (dns.status === "propagated") report.dnsReady++;

    // Check HTTP (only if DNS is propagated)
    let http = { status: null as number | null, ok: false };
    if (dns.status === "propagated") {
      http = await checkHttp(domain.domain);
      if (http.ok) report.httpOk++;
    }

    const status: DomainStatus = {
      domain: domain.domain,
      trackName: domain.track_name,
      cost: domain.cost_usd,
      createdAt: domain.created_at,
      dbStatus,
      dnsStatus: dns.status,
      nameservers: dns.nameservers,
      httpStatus: http.status,
      httpOk: http.ok,
      lastChecked: new Date().toISOString(),
    };

    report.domains.push(status);

    // Print status
    const dnsIcon = dns.status === "propagated" ? "✓" : "⏳";
    const httpIcon = http.ok ? "✓" : (dns.status === "propagated" ? "✗" : "-");
    console.log(`DNS:${dnsIcon} HTTP:${httpIcon}`);
  }

  // Save report to file
  const statusDir = path.join(process.cwd(), "status");
  if (!fs.existsSync(statusDir)) {
    fs.mkdirSync(statusDir, { recursive: true });
  }

  const reportPath = path.join(statusDir, "domains.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  // Generate markdown summary
  const markdown = generateMarkdown(report);
  const markdownPath = path.join(statusDir, "README.md");
  fs.writeFileSync(markdownPath, markdown);

  console.log("\n" + "=".repeat(60));
  console.log("Status Report Generated");
  console.log("=".repeat(60));
  console.log(`Total: ${report.totalDomains} domains`);
  console.log(`Active: ${report.activeCount} | Pending: ${report.pendingCount} | Disabled: ${report.disabledCount}`);
  console.log(`DNS Ready: ${report.dnsReady} | HTTP OK: ${report.httpOk}`);
  console.log(`\nSaved to: ${reportPath}`);
  console.log(`Markdown: ${markdownPath}`);
}

function generateMarkdown(report: StatusReport): string {
  const lines: string[] = [
    "# Domain Status",
    "",
    `Last updated: ${new Date(report.generatedAt).toLocaleString()}`,
    "",
    "## Summary",
    "",
    `| Metric | Count |`,
    `|--------|-------|`,
    `| Total Domains | ${report.totalDomains} |`,
    `| Active | ${report.activeCount} |`,
    `| Pending | ${report.pendingCount} |`,
    `| Disabled | ${report.disabledCount} |`,
    `| DNS Propagated | ${report.dnsReady} |`,
    `| HTTP OK | ${report.httpOk} |`,
    "",
    "## Domains",
    "",
    "| Domain | Track | Status | DNS | HTTP |",
    "|--------|-------|--------|-----|------|",
  ];

  for (const d of report.domains) {
    const dnsIcon = d.dnsStatus === "propagated" ? "✅" : "⏳";
    const httpIcon = d.httpOk ? "✅" : (d.dnsStatus === "propagated" ? "❌" : "➖");
    const statusIcon = d.dbStatus === "active" ? "✅" : (d.dbStatus === "disabled" ? "🚫" : "⏳");
    lines.push(`| ${d.domain} | ${d.trackName} | ${statusIcon} | ${dnsIcon} | ${httpIcon} |`);
  }

  lines.push("");
  lines.push("---");
  lines.push(`*Auto-generated by check-status.ts*`);

  return lines.join("\n");
}

main().catch(console.error);
