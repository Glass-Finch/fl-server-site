/**
 * Shared domain types for domain management components
 */

export type ActionType = "disable" | "enable" | "redirect" | "dns" | "refresh" | "remove";

export interface DnsDetails {
  records: Array<{
    type: string;
    host: string;
    value: string;
  }>;
  verification: {
    txtHost: string | null;
    txtValue: string | null;
    verified: boolean;
  };
  vercel: {
    added: boolean;
    verified: boolean;
  };
  expectedARecord: string;
}

export interface ActionResult {
  success: boolean;
  error?: string;
  records?: DnsDetails["records"];
  verification?: DnsDetails["verification"];
  vercel?: DnsDetails["vercel"];
  expectedARecord?: string;
  dnsDetails?: DnsDetails;
}
