/**
 * Test Fixtures
 *
 * Reusable test data factories.
 */

// ============================================================================
// Domain Fixtures
// ============================================================================

export interface DomainFixture {
  id?: string;
  domain: string;
  label: string;
  tld: string;
  cost_usd: number;
  registrar: "namesilo" | "namecheap";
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
  created_at?: string;
}

/**
 * Create a domain fixture for testing.
 * id and created_at are optional - only include them if your test needs them.
 */
export function createDomainFixture(overrides: Partial<DomainFixture> = {}): DomainFixture {
  const label = overrides.label ?? "test";
  const domain = overrides.domain ?? `${label}.online`;

  return {
    domain,
    label,
    tld: "online",
    cost_usd: 2.99,
    registrar: "namesilo",
    track_id: "track123",
    track_name: "Test Song",
    disabled: false,
    redirect_to: null,
    vercel_domain_added: false,
    vercel_verified: false,
    vercel_nameservers_set: false,
    verification_txt_host: null,
    verification_txt_value: null,
    verification_attempts: 0,
    last_error: null,
    ...overrides,
  };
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

export function createTrackFixture(overrides: Partial<TrackFixture> = {}): TrackFixture {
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
