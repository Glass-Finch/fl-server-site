/**
 * Registrar Abstraction Layer
 *
 * Provides a unified interface for domain operations across
 * different registrars (NameSilo, Namecheap).
 *
 * Usage:
 *   const client = getRegistrarClient('namecheap');
 *   const result = await client.verifyDomainOwnership('example.com');
 *   if (result.error) { handle error }
 *   if (result.owned) { domain is owned }
 */

import type { Registrar } from "./supabase";
import * as namesilo from "./namesilo";
import * as namecheap from "./namecheap";

// Unified DNS record type (common denominator)
export interface DnsRecord {
  name: string;
  type: string;
  address: string;
  ttl: number;
}

// Ownership verification result
export interface OwnershipResult {
  owned: boolean;
  error?: string;
}

// Registrar client interface
export interface RegistrarClient {
  /** Verify that a domain is owned by this registrar account */
  verifyDomainOwnership: (domain: string) => Promise<OwnershipResult>;

  /** Get DNS records for a domain */
  getDnsRecords: (domain: string) => Promise<DnsRecord[]>;

  /** Set the A record to point to Vercel */
  setVercelARecord: (domain: string) => Promise<{ added: boolean; message: string }>;
}

/**
 * Get a registrar client for the specified registrar
 */
export function getRegistrarClient(registrar: Registrar): RegistrarClient {
  switch (registrar) {
    case "namesilo":
      return {
        verifyDomainOwnership: namesilo.verifyDomainOwnership,
        getDnsRecords: async (domain: string) => {
          const records = await namesilo.getDnsRecords(domain);
          return records.map((r) => ({
            name: r.host,
            type: r.type,
            address: r.value,
            ttl: r.ttl,
          }));
        },
        setVercelARecord: async (domain: string) => {
          const result = await namesilo.setVercelARecord(domain);
          return { added: result.added, message: result.message };
        },
      };

    case "namecheap":
      return {
        verifyDomainOwnership: namecheap.verifyDomainOwnership,
        getDnsRecords: async (domain: string) => {
          const records = await namecheap.getDnsRecords(domain);
          return records.map((r) => ({
            name: r.name,
            type: r.type,
            address: r.address,
            ttl: r.ttl,
          }));
        },
        setVercelARecord: async (domain: string) => {
          const result = await namecheap.setVercelARecord(domain);
          return { added: result.added, message: result.message };
        },
      };

    /* v8 ignore next 4 -- @preserve TypeScript exhaustiveness check - unreachable at runtime */
    default: {
      const _exhaustive: never = registrar;
      throw new Error(`Unknown registrar: ${_exhaustive}`);
    }
  }
}

/**
 * Validate that a string is a valid registrar
 */
export function isValidRegistrar(value: string): value is Registrar {
  return value === "namesilo" || value === "namecheap";
}
