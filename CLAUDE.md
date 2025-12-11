# Audio Queendom (Domain Roulette Control Plane)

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

## Current Work: Post-Merge Bug Fixes (December 2025)

### Status: Merged to Main, Fixing Production Bugs

**Production:** https://fl-server-site.vercel.app
**Branch:** `dev` (working on bug fixes)

### What's Working

| Feature | Status | Notes |
|---------|--------|-------|
| Custom Spotify Player | ⚠️ UI works | "Listen here" blocked by token scope issue |
| Synced Lyrics | ✅ Working | Karaoke-style with auto-scroll |
| Waveform | ⚠️ Needs fixes | Too tall, decorations confusing, idle too fast |
| Logs | ✅ Working | Real-time via Supabase |
| Layout | ⚠️ Needs cleanup | Left panel has too many nested boxes |

### Active Bug Fixes

| # | Priority | Description | Status |
|---|----------|-------------|--------|
| **#44** | CRITICAL | Invalid Spotify token scopes - "Listen here" blocked | Pending (needs re-auth) |
| **#45** | HIGH | Visualizer bars too tall (128px → 64px) | Pending |
| **#46** | HIGH | Remove SIGNAL label and flow arrows | Pending |
| **#47** | HIGH | Idle animation too fast (needs subtle breathing) | Pending |
| **#48** | HIGH | Left panel UI cleanup (too many nested boxes) | Pending |

### Token Scope Issue (#44)

The Spotify refresh token is missing required scopes:
- `streaming` - Required for Web Playback SDK
- `user-modify-playback-state` - Required for play/pause/seek
- `user-read-playback-state` - Required for reading playback

**Fix:** Re-authorize via OAuth flow with correct scopes, update `SPOTIFY_REFRESH_TOKEN` in Vercel.

### Previously Completed Issues

#### Merged from feature/spotify-player
| # | Description |
|---|-------------|
| **#29** | ✅ Token caching for Spotify API calls |
| **#30** | ✅ Position interpolation bug on pause/resume |
| **#31** | ✅ Waveform respects isPlaying state |
| **#32** | ✅ Album art empty string check |
| **#33** | ✅ Extract shared useFetchLyrics hook |
| **#34** | ✅ Add ARIA labels to SpotifyPlayer controls |
| **#35** | ✅ Standardize animation timing to 2s |
| **#36** | ✅ Add responsive layout for mobile/tablet |

#### Other Open Issues
| # | Priority | Description |
|---|----------|-------------|
| **#42** | LOW | Rebrand: Change site name to Audio Queendom |
| **#28** | MEDIUM | Fix lyrics API route tests |
| **#25** | MEDIUM | Manual domain management with interactive log panel |
| **#18** | LOW | Audio visualization research (Spotify API deprecated) |

### New Components Created (#26)

| File | Purpose |
|------|---------|
| `src/hooks/useSpotifyPlayer.ts` | SDK wrapper with position interpolation |
| `src/hooks/useLyricSync.ts` | Binary search for lyric line matching |
| `src/hooks/useBeatSync.ts` | Beat phase calculation from position + BPM |
| `src/app/components/SpotifyPlayer.tsx` | Custom player UI with playlist |
| `src/app/components/SyncedLyrics.tsx` | Karaoke lyrics with highlighting |

### Commands

```bash
npm run build          # Build and check for errors
npm run test:ci        # Run tests
npm run dev            # Local development
```

---

## Dashboard Enhancement History (December 2025)

### Issues Fixed

| Issue | Problem | Solution |
|-------|---------|----------|
| #20-24 | Various dashboard bugs | All fixed |
| #23 | Logs empty | Invalid anon key - regenerated |
| #22 | Lyrics not showing | Genius blocked by Cloudflare - switched to LRCLIB |
| #24 | Last sync shows "--" | Now updates on each poll |
| #21 | Waveform not animating | Simplified for 80px container |
| #20 | Song not syncing | Immediate poll on mount |

### Key Learnings

1. **Always verify API keys** - Just because code compiles doesn't mean features work
2. **Test on production** - Local dev can mask env var issues
3. **Genius blocks server-side scraping** - Cloudflare returns "Just a moment..." page
4. **LRCLIB is great** - Free, no auth, returns synced lyrics with timestamps
5. **Spotify SDK limitations** - Audio stream is DRM protected, no direct FFT access
