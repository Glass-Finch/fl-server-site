# Domain Roulette Control Plane

## Quick Reference

**Production URL:** https://fl-server-site.vercel.app
**GitHub:** https://github.com/Glass-Finch/fl-server-site
**Target Project ID:** prj_w1a2VNC6ucZ3Rsxp5chJsCA7gTGT

## What This Does

Monitors a Spotify playlist and registers a domain for the **single most recent track** (first 5 chars + .online), then attaches it to an existing Vercel project. Runs every 5 minutes via GitHub Actions.

**CRITICAL - Single Track Only**:
- Each sync checks ONLY the most recent track in the playlist
- If it's already processed → do nothing
- If it's new → register a domain for it
- Older unprocessed tracks are NEVER processed (no backlog)

This allows Frank to add a song and get a predictable URL (e.g., "Fatha Fig Ya" → `fatha.online`).

## Architecture

```
GitHub Actions (5 min cron)
         │
         ▼
    /api/sync ──────┬──────┬──────┬──────► Supabase (state)
                    │      │      │
                    ▼      ▼      ▼
              Spotify  NameSilo  Vercel
              (tracks) (domains) (attach)
                                    │
                                    ▼
                          Target Vercel Project
                          (receives all traffic)
```

## Key Files

| File | Purpose |
|------|---------|
| `src/app/api/sync/route.ts` | Main sync endpoint - polls Spotify, registers domains |
| `src/app/api/health/route.ts` | Health check endpoint |
| `src/lib/spotify.ts` | Spotify API client with token refresh |
| `src/lib/namesilo.ts` | Domain registration, DNS records, A record setup |
| `src/lib/vercel.ts` | Add/verify domains on Vercel project |
| `src/lib/supabase.ts` | Database operations |
| `src/lib/domain-generator.ts` | Song title → domain candidates |
| `src/lib/budget.ts` | Spending limits |
| `scripts/*.ts` | CLI tools for domain management |

## CLI Commands

```bash
npm run list-domains              # List all registered domains
npm run disable-domain <domain>   # Block a domain (404)
npm run enable-domain <domain>    # Re-enable a domain
npm run redirect-domain <domain> <url>  # Set redirect
```

## Configuration

All config is via environment variables (set in Vercel):

| Variable | Purpose |
|----------|---------|
| `DRY_RUN` | Set to `false` to enable real registration |
| `MAX_COST_PER_DOMAIN_USD` | Max price per domain (default: $5) |
| `MAX_DAILY_SPEND_USD` | Daily budget limit (default: $20) |
| `MAX_DAILY_DOMAINS` | Max domains per day (default: 10) |
| `TLDS` | TLD to use (default: `online` - DO NOT add others without careful consideration) |

## Domain Registration Flow

1. **Sync triggered** (every 5 min via GitHub Actions)
2. **Get most recent track** from Spotify playlist (sorted by added_at)
3. **Check if processed**: If track_id exists in domains table → STOP (nothing to do)
4. **Generate candidates**: `trackname` → `track.online`, then `track9.online` as fallback
5. **Check availability** via NameSilo API
6. **Register** first available non-premium domain under budget
7. **Add to Vercel** project → get TXT verification challenge
8. **Add TXT record** via NameSilo DNS API
9. **Verify** domain with Vercel (retries on subsequent syncs)
10. **Set A record** at NameSilo to point to Vercel (76.76.21.21)

## Database Tables (Supabase)

- `domains` - Registered domains with Vercel integration status
- `sync_state` - Last sync timestamp and playlist snapshot
- `daily_spend` - Budget tracking

## Monitoring

- **Health check**: `curl https://fl-server-site.vercel.app/api/health`
- **GitHub Actions**: https://github.com/Glass-Finch/fl-server-site/actions
- **Manual sync**: `gh workflow run sync.yml --repo Glass-Finch/fl-server-site`

## Common Tasks

### Enable Domain Registration
Change `DRY_RUN` to `false` in Vercel environment variables.

### Check Sync Status
```bash
curl -s https://fl-server-site.vercel.app/api/sync \
  -X POST \
  -H "Authorization: Bearer $SYNC_SECRET" \
  -H "Content-Type: application/json"
```

### Add Funds to NameSilo
Go to https://www.namesilo.com and add account balance.

### Refresh Spotify Token
If token expires, re-authorize via OAuth flow and update `SPOTIFY_REFRESH_TOKEN` in Vercel.

## Target Project Setup

The target project (separate repo) must implement blocking middleware. See `templates/middleware-blocking.ts` for a template.

---

## Testing Plan (Comprehensive)

### Philosophy
- Test real APIs for read-only operations (catches API format changes)
- Only mock operations that cost money or modify production state

### What's Real vs Mocked

| Operation | Test Type | Reason |
|-----------|-----------|--------|
| Spotify playlist fetch | REAL | Read-only |
| NameSilo availability check | REAL | Read-only |
| NameSilo registerDomain | MOCK | Costs $1-5 |
| NameSilo DNS records | MOCK | Modifies DNS |
| Vercel addDomain/verify | MOCK | Don't pollute project |
| Vercel getDomainStatus | REAL | Read-only on existing |
| Supabase | REAL | Use production DB |

### Test Files

| File | Purpose |
|------|---------|
| `vitest.config.ts` | Test configuration |
| `src/test/setup.ts` | Global setup, env vars |
| `src/test/helpers.ts` | Test utilities (createTestRequest) |
| `src/lib/*.test.ts` | Unit tests for each lib |
| `src/lib/*.integration.test.ts` | Real API tests |
| `src/app/api/sync/route.test.ts` | Integration tests |
| `.github/workflows/test.yml` | CI pipeline |

### CI Secrets Needed

Add to GitHub repo settings → Secrets:
- `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN`
- `SPOTIFY_PLAYLIST_ID`, `NAMESILO_API_KEY`
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`

### Running Tests

```bash
npm test           # Watch mode
npm run test:ci    # Single run with coverage
```

### Key Edge Cases to Test

| Scenario | Expected Behavior |
|----------|-------------------|
| Track names < 3 chars | Return empty candidates, skip registration |
| Names with only special chars | Return empty candidates, skip registration |
| Both base and base9 unavailable | Return null, log error, skip |
| Domain becomes premium mid-check | Pre-registration check rejects |
| Budget at exact limit | Deny registration |
| Concurrent sync attempts | Second request gets 409 |
| Registration success + DB failure | Log error, don't double-register |

### Critical Money Protection

1. **`registerDomain()`** - ALWAYS mocked in tests
2. **Budget checks** - Must be tested at exact limits
3. **Premium domain filtering** - Must verify `premium === 0` check
4. **Sync lock** - Must prevent concurrent registrations

### Potential Issues & Solutions

1. **Supabase singleton**: Use `vi.resetModules()` before importing
2. **Module import order**: Use dynamic imports in tests
3. **Rate limiter state**: Reset modules between tests
4. **Coverage thresholds**: Start at 0%, increase after tests exist

---

## Dashboard Enhancement Plan (Current Work)

### Overview

Enhance the AUDIOSCAPER_SYSTEMS dashboard with:
1. **Waveform connecting panels** - Horizontal bridge with audio-reactive animation
2. **Lyrics display** - Genius API integration below Spotify player
3. **Real-time logs** - Supabase `sync_logs` table with live updates
4. **Custom typography** - Inter + JetBrains Mono fonts
5. **Spotify OAuth** (optional) - For real audio visualization (Premium required)

### New Environment Variables

```env
GENIUS_CLIENT_ID=...
GENIUS_CLIENT_SECRET=...
GENIUS_ACCESS_TOKEN=...
```

### New Files to Create

| File | Purpose |
|------|---------|
| `src/lib/genius.ts` | Genius API client for lyrics |
| `src/app/components/LyricsPanel.tsx` | Lyrics display component |
| `src/app/api/lyrics/route.ts` | Genius lyrics proxy API |
| `supabase/migrations/*_create_sync_logs.sql` | Logs table migration |

### Files to Modify

| File | Changes |
|------|---------|
| `src/app/globals.css` | Custom fonts, enhanced animations |
| `src/app/layout.tsx` | Font imports (Inter, JetBrains Mono) |
| `src/app/Dashboard.tsx` | Add lyrics panel, refine layout |
| `src/app/components/WaveformVisualizer.tsx` | Sophisticated audio-reactive animation |
| `src/app/components/LogPanel.tsx` | Real-time Supabase subscription |
| `src/lib/supabase.ts` | Add log functions (insertLog, getRecentLogs) |
| `src/app/api/sync/route.ts` | Write to sync_logs table |

### Database Changes

New table `sync_logs`:
```sql
CREATE TABLE sync_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error', 'success')),
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb
);
```

### Execution Order

1. Add custom fonts (Inter + JetBrains Mono) to layout.tsx
2. Update globals.css with font variables and enhanced animations
3. Create Supabase migration for sync_logs table
4. Add log functions to supabase.ts
5. Update sync route to write logs
6. Update LogPanel with real-time Supabase subscription
7. Refactor WaveformVisualizer for sophisticated animation
8. Create Genius API client and lyrics route
9. Create LyricsPanel component
10. Update Dashboard layout with lyrics panel

### Audio Visualization Strategy

**Hybrid approach:**
- Default: Sophisticated algorithmic animation (bass/mid/treble simulation with Perlin-like noise)
- Optional: Spotify OAuth + Web Playback SDK for real audio data (Premium required)

The sophisticated fallback uses multiple sine waves at different frequencies to simulate audio-reactive behavior without requiring user authentication.

### Current Progress (Todo List)

| # | Task | Status |
|---|------|--------|
| 1 | Add custom fonts (Inter + JetBrains Mono) | ✅ DONE |
| 2 | Update globals.css with enhanced animations | ✅ DONE |
| 3 | Create Supabase migration for sync_logs | ✅ DONE |
| 4 | Add log functions to supabase.ts | ✅ DONE |
| 5 | Update sync route to write logs | ✅ DONE |
| 6 | Update LogPanel with real-time subscription | ✅ DONE |
| 7 | Create Genius API client and lyrics route | ✅ DONE |
| 8 | Create LyricsPanel component | ✅ DONE |
| 9 | Update Dashboard layout with lyrics panel | ✅ DONE |
| 10 | Deploy secrets to Vercel/GitHub | ✅ DONE |

### Completed Changes (Dashboard Enhancement - December 2025)

1. **layout.tsx** - Added Inter and JetBrains Mono fonts via next/font/google
2. **globals.css** - Added font variables, enhanced animations, fade-in for logs
3. **supabase/migrations/20251210000001_add_sync_logs.sql** - Created sync_logs table with Realtime enabled
4. **src/lib/supabase.ts** - Added `insertLog()`, `getRecentLogs()`, `createLogsChannel()` functions
5. **src/lib/supabase-client.ts** - NEW: Client-side Supabase client for browser Realtime subscriptions
6. **src/app/api/sync/route.ts** - Comprehensive logging throughout sync process
7. **src/app/components/LogPanel.tsx** - Refactored to use Supabase Realtime (live log streaming)
8. **src/lib/genius.ts** - NEW: Genius API client with search and lyrics scraping
9. **src/app/api/lyrics/route.ts** - NEW: Lyrics API endpoint
10. **src/app/components/LyricsPanel.tsx** - NEW: Lyrics display component with song metadata
11. **src/app/Dashboard.tsx** - Updated with LyricsPanel below Spotify embed

### Environment Variables Added

**Genius API:**
- `GENIUS_CLIENT_ID` = szl7T1wvHLWnGWz6qVA7ApoQlxHbim36aVvExs6L2PJJ-2c4A6CMA3jMsGmSSPXV
- `GENIUS_CLIENT_SECRET` = qq9ubaEO6PvEFz2YczcAToD_Pb4grzJLBWl18Vsmbcksv9npKD-XpMwPQuvFAZGYXYV6rD9j90Y83WVRCzD3zA
- `GENIUS_ACCESS_TOKEN` = Hj9SjcHjiZ7IIfrNv5dKVq0s8_nLKoMe44A3jNzYMVZchRm4acqQJLlBM7WNvLOu

**Public Supabase (for client-side Realtime):**
- `NEXT_PUBLIC_SUPABASE_URL` = https://qgyxffmvtnjgwdnrpvaz.supabase.co
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

All secrets deployed to both Vercel (production) and GitHub (CI)
