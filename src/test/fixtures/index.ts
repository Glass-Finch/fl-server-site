/**
 * Test Fixtures
 *
 * Reusable test data factories.
 */

// ============================================================================
// Domain Fixtures
// ============================================================================

export interface DomainFixture {
  id: string;
  domain: string;
  label: string;
  tld: string;
  cost_usd: number;
  track_id: string;
  track_name: string;
  disabled: boolean;
  redirect_to: string | null;
  vercel_domain_added: boolean;
  vercel_verified: boolean;
  vercel_nameservers_set: boolean;
  verification_txt_host: string | null;
  verification_txt_value: string | null;
  verification_attempts: number;
  last_error: string | null;
  created_at: string;
}

let domainCounter = 0;

export function createDomainFixture(
  overrides: Partial<DomainFixture> = {}
): DomainFixture {
  domainCounter++;
  const id = overrides.id ?? `domain-${domainCounter}`;
  const label = overrides.label ?? `test${domainCounter}`;

  return {
    id,
    domain: `${label}.online`,
    label,
    tld: "online",
    cost_usd: 2.99,
    track_id: `track-${domainCounter}`,
    track_name: `Test Track ${domainCounter}`,
    disabled: false,
    redirect_to: null,
    vercel_domain_added: true,
    vercel_verified: true,
    vercel_nameservers_set: true,
    verification_txt_host: null,
    verification_txt_value: null,
    verification_attempts: 0,
    last_error: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

/**
 * Create a domain needing Vercel setup
 */
export function createPendingDomainFixture(
  overrides: Partial<DomainFixture> = {}
): DomainFixture {
  return createDomainFixture({
    vercel_domain_added: false,
    vercel_verified: false,
    vercel_nameservers_set: false,
    ...overrides,
  });
}

/**
 * Create a domain needing verification
 */
export function createUnverifiedDomainFixture(
  overrides: Partial<DomainFixture> = {}
): DomainFixture {
  return createDomainFixture({
    vercel_domain_added: true,
    vercel_verified: false,
    verification_txt_host: "_vercel",
    verification_txt_value: "vc-domain-verify=abc123",
    ...overrides,
  });
}

// ============================================================================
// Track Fixtures
// ============================================================================

export interface TrackFixture {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  album: {
    name: string;
    images: Array<{ url: string; width: number; height: number }>;
  };
  duration_ms: number;
  added_at: string;
}

let trackCounter = 0;

export function createTrackFixture(
  overrides: Partial<TrackFixture> = {}
): TrackFixture {
  trackCounter++;
  return {
    id: `track-${trackCounter}`,
    name: `Test Song ${trackCounter}`,
    artists: [{ name: `Artist ${trackCounter}` }],
    album: {
      name: `Album ${trackCounter}`,
      images: [
        { url: "https://example.com/large.jpg", width: 640, height: 640 },
        { url: "https://example.com/medium.jpg", width: 300, height: 300 },
        { url: "https://example.com/small.jpg", width: 64, height: 64 },
      ],
    },
    duration_ms: 180000,
    added_at: new Date().toISOString(),
    ...overrides,
  };
}

// ============================================================================
// Playlist Fixtures
// ============================================================================

export interface PlaylistResponseFixture {
  snapshot_id: string;
  tracks: TrackFixture[];
}

export function createPlaylistResponseFixture(
  trackCount: number,
  snapshotId?: string
): PlaylistResponseFixture {
  return {
    snapshot_id: snapshotId ?? `snapshot-${Date.now()}`,
    tracks: Array.from({ length: trackCount }, () => createTrackFixture()),
  };
}

// ============================================================================
// NameSilo Fixtures
// ============================================================================

export interface AvailabilityFixture {
  domain: string;
  available: boolean;
  price: number;
  premium: 0 | 1;
}

export function createAvailabilityFixture(
  domain: string,
  overrides: Partial<AvailabilityFixture> = {}
): AvailabilityFixture {
  return {
    domain,
    available: true,
    price: 2.99,
    premium: 0,
    ...overrides,
  };
}

export function createAvailabilityResponse(
  available: AvailabilityFixture[],
  unavailable: string[] = []
): { available: AvailabilityFixture[]; unavailable: string[] } {
  return { available, unavailable };
}

// ============================================================================
// Constants
// ============================================================================

export const DEFAULT_BUDGET_LIMITS = {
  maxCostPerDomain: 5,
  maxDailySpend: 20,
  maxDailyDomains: 10,
};

export const DEFAULT_VERCEL_RESPONSE = {
  name: "test.online",
  verified: true,
  verification: [],
};

export const VERCEL_IP = "76.76.21.21";

// ============================================================================
// Reset counters (call in beforeEach if needed)
// ============================================================================

export function resetFixtureCounters(): void {
  domainCounter = 0;
  trackCounter = 0;
}
