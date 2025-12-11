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

## Dashboard Enhancement - BROKEN (December 2025)

### ⚠️ CRITICAL: Features Not Working in Production

**Status: Code was committed but features are NOT functional on production site.**

The following issues were "fixed" in PR #19 but are **still broken** on https://fl-server-site.vercel.app:

| Feature | Expected | Actual | Root Cause | GitHub Issue |
|---------|----------|--------|------------|--------------|
| Logs | Real-time log panel | ✅ FIXED | Invalid anon key | #23 |
| Lyrics | Display lyrics | ✅ FIXED | Switched to LRCLIB API | #22 |
| Last sync | Shows timestamp | ✅ FIXED | Now updates on poll | #24 |
| Waveform | Animated bars | ✅ FIXED | Simplified for 80px width | #21 |
| Layout | Panels close | ✅ FIXED | Reduced to 80px | NEW |
| Song sync | Track updates | ✅ FIXED | Immediate poll on mount | #20 |

### Root Cause: INVALID ANON KEY (FIXED Dec 2025)

**Browser console errors revealed:**

```
401 on /rest/v1/sync_logs - UNAUTHORIZED
WebSocket connection failed - Realtime blocked
404 on /api/audio-features - Spotify API deprecated
```

**The Supabase anon key was INVALID/STALE.**

**FIXED:** Updated anon key in `.env.local` and Vercel, redeployed.

**Remaining issues:**
- `/api/audio-features` returns 404 - Spotify deprecated Audio Features API Nov 2024. See #18.

**Resolved in Dec 2025:**
- ✅ Anon key was stale - regenerated and updated in Vercel
- ✅ Genius lyrics blocked by Cloudflare - replaced with LRCLIB (free, no auth)
- ✅ lastSync only updated on manual refresh - now updates every poll
- ✅ Waveform too wide for 80px container - simplified layout
- ✅ Center column 180px too wide - reduced to 80px

### Files Changed (May Need Re-Investigation)

| File | Purpose | Status |
|------|---------|--------|
| `src/app/Dashboard.tsx` | Main dashboard with polling | ❓ VERIFY |
| `src/app/components/WaveformVisualizer.tsx` | Waveform animation | ❓ VERIFY |
| `src/app/components/LyricsPanel.tsx` | Lyrics display | ❓ VERIFY |
| `src/app/components/LogPanel.tsx` | Log panel with Realtime | ❓ VERIFY |
| `src/hooks/useAudioAnalyser.ts` | Audio simulation hooks | ❓ VERIFY |
| `src/lib/supabase-client.ts` | Client-side Supabase | ❓ VERIFY |
| `src/app/api/lyrics/route.ts` | Lyrics API | ❓ VERIFY |
| `src/app/api/audio-features/route.ts` | Audio features API | ❓ VERIFY |
| `supabase/migrations/20251210000003_add_sync_logs_rls.sql` | RLS policies | ❓ VERIFY |

### Environment Variables Required

**Genius API:**
```env
GENIUS_CLIENT_ID=...
GENIUS_CLIENT_SECRET=...
GENIUS_ACCESS_TOKEN=...
```

**Public Supabase (for client-side Realtime):**
```env
NEXT_PUBLIC_SUPABASE_URL=https://qgyxffmvtnjgwdnrpvaz.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### Typography Changes (May Be Working)

- Font changed from Inter to IBM Plex Sans
- Minimum font size increased to 12px (`text-xs`)

### Commits in PR #19 (All Need Verification)

| Commit | Issue | Description |
|--------|-------|-------------|
| `fd873dc` | #9 | RLS policies for sync_logs |
| `65d61fc` | #5 | Nested div parsing in lyrics |
| `d74005e` | #4 | Track polling + trackId |
| `c26a71a` | #7, #15, #16 | Horizontal waveform |
| `0458c6c` | #6, #11, #12, #14 | Audio-reactive SDK |
| `a667316` | #8 | Font sizes |
| `9c57e22` | #10 | IBM Plex Sans |

### Debugging Steps

1. **Check browser console** for JavaScript errors
2. **Check Network tab** for failed API calls
3. **Verify Vercel env vars** are set correctly
4. **Test API endpoints** directly:
   ```bash
   curl https://fl-server-site.vercel.app/api/status
   curl https://fl-server-site.vercel.app/api/lyrics?title=Test&artist=Test
   curl https://fl-server-site.vercel.app/api/audio-features?trackId=xxx
   ```
5. **Check Supabase** for RLS policy status and sync_logs table data
