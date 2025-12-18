/**
 * Shared Mock Setup Utilities
 *
 * Reusable mock factories for common dependencies.
 * Use these to reduce boilerplate in test files.
 */

import { vi, Mock } from "vitest";

// ============================================================================
// Supabase Mocks
// ============================================================================

export interface SupabaseMocks {
  getDomainByName: Mock;
  getDomainByTrackId: Mock;
  getAllDomains: Mock;
  insertDomain: Mock;
  updateDomain: Mock;
  removeDomain: Mock;
  enableDomain: Mock;
  disableDomain: Mock;
  setDomainRedirect: Mock;
  getAllProcessedTrackIds: Mock;
  getDomainsNeedingVercelSetup: Mock;
  getDomainsNeedingVerification: Mock;
  getDomainsNeedingNameservers: Mock;
  getSyncState: Mock;
  updateSyncState: Mock;
  acquireSyncLock: Mock;
  releaseSyncLock: Mock;
  insertLog: Mock;
  upsertPlaylistCache: Mock;
  getPlaylistCache: Mock;
}

export function createSupabaseMocks(): SupabaseMocks {
  return {
    getDomainByName: vi.fn(),
    getDomainByTrackId: vi.fn(),
    getAllDomains: vi.fn(),
    insertDomain: vi.fn(),
    updateDomain: vi.fn(),
    removeDomain: vi.fn(),
    enableDomain: vi.fn(),
    disableDomain: vi.fn(),
    setDomainRedirect: vi.fn(),
    getAllProcessedTrackIds: vi.fn(),
    getDomainsNeedingVercelSetup: vi.fn(),
    getDomainsNeedingVerification: vi.fn(),
    getDomainsNeedingNameservers: vi.fn(),
    getSyncState: vi.fn(),
    updateSyncState: vi.fn(),
    acquireSyncLock: vi.fn().mockResolvedValue(true),
    releaseSyncLock: vi.fn().mockResolvedValue(undefined),
    insertLog: vi.fn().mockResolvedValue(undefined),
    upsertPlaylistCache: vi.fn().mockResolvedValue(undefined),
    getPlaylistCache: vi.fn(),
  };
}

// ============================================================================
// NameSilo Mocks
// ============================================================================

export interface NamesiloMocks {
  checkAvailability: Mock;
  registerDomain: Mock;
  verifyDomainOwnership: Mock;
  getDnsRecords: Mock;
  getDomainInfo: Mock;
  addDnsRecord: Mock;
  setVercelARecord: Mock;
  findAvailableDomain: Mock;
}

export function createNamesiloMocks(): NamesiloMocks {
  return {
    checkAvailability: vi.fn(),
    registerDomain: vi.fn(),
    verifyDomainOwnership: vi.fn(),
    getDnsRecords: vi.fn().mockResolvedValue([]),
    getDomainInfo: vi.fn(),
    addDnsRecord: vi.fn(),
    setVercelARecord: vi.fn(),
    findAvailableDomain: vi.fn(),
  };
}

// ============================================================================
// Vercel Mocks
// ============================================================================

export interface VercelMocks {
  addDomainToProject: Mock;
  verifyDomain: Mock;
  removeDomain: Mock;
  parseVerificationInfo: Mock;
}

export function createVercelMocks(): VercelMocks {
  return {
    addDomainToProject: vi.fn(),
    verifyDomain: vi.fn(),
    removeDomain: vi.fn(),
    parseVerificationInfo: vi.fn(),
  };
}

// ============================================================================
// Spotify Mocks
// ============================================================================

export interface SpotifyMocks {
  getAllPlaylistTracksWithSnapshot: Mock;
  getCurrentlyPlaying: Mock;
  getPlaylistInfo: Mock;
}

export function createSpotifyMocks(): SpotifyMocks {
  return {
    getAllPlaylistTracksWithSnapshot: vi.fn(),
    getCurrentlyPlaying: vi.fn(),
    getPlaylistInfo: vi.fn(),
  };
}

// ============================================================================
// Budget Mocks
// ============================================================================

export interface BudgetMocks {
  checkBudget: Mock;
  canAffordDomain: Mock;
  recordDomainCost: Mock;
  isDryRun: Mock;
  getBudgetLimits: Mock;
}

export function createBudgetMocks(): BudgetMocks {
  return {
    checkBudget: vi.fn(),
    canAffordDomain: vi.fn().mockResolvedValue(true),
    recordDomainCost: vi.fn().mockResolvedValue(undefined),
    isDryRun: vi.fn().mockReturnValue(false),
    getBudgetLimits: vi.fn().mockReturnValue({
      maxCostPerDomain: 5,
      maxDailySpend: 20,
      maxDailyDomains: 10,
    }),
  };
}

// ============================================================================
// Auth Mock (always returns true by default)
// ============================================================================

export function createAuthMock() {
  return {
    isAuthorized: vi.fn().mockReturnValue(true),
  };
}
