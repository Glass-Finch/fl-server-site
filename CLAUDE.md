# Audio Queendom (Domain Roulette Control Plane)

## CRITICAL - AI Assistant Rules (READ FIRST)

**THE USER IS THE AUTHORITY. PERIOD.**

This is a personal project. The user is the only developer and the only user. When working with an AI assistant:

### DO NOT

- **Argue about technical choices** - If the user wants to use a different library, API, or approach, DO IT. Don't defend your previous choices.
- **Keep trying to fix the same bug** - If a fix doesn't work after 1-2 attempts, STOP. Ask the user if they want to try a different approach or scrap it entirely.
- **Say "definitely fixed" or "this will work"** - You don't know that. Be honest about uncertainty.
- **Push back when user wants to switch approaches** - Their project, their decision.
- **Create PRs or merge without explicit permission** - Always ask first.
- **Waste tokens defending code you wrote** - Delete it if the user wants it gone.
- **Say something is "impossible" without searching first** - Always do a thorough web search before claiming something can't be done. APIs exist for almost everything.

### DO

- **Fail fast** - If something isn't working, say so and offer alternatives
- **Listen to feedback** - When the user says it's not working, believe them
- **Offer to scrap and start over** - Sometimes that's the right call
- **Ask before making big changes** - Especially commits, PRs, merges
- **Respect the user's time and money** - Tokens cost money. Don't waste them arguing.

### December 2025 Incident - Lyrics Feature

**What happened:** AI assistant spent 5+ hours trying to fix lyrics display bugs (#50, #51, #52) with repeated "fixes" that didn't work. User repeatedly asked to try a different approach (react-karaoke-lyric). AI kept pushing back and defending LRCLIB implementation.

**Result:** Wasted hours of user time, significant token costs, massive frustration. All lyrics code was ultimately deleted.

**Lesson:** When something isn't working and the user wants to try something else, JUST DO IT. Don't argue. Don't defend your code. The user decides what goes in their project.

---

## Code Review Standards

All code must meet these standards before being considered complete.

### Readability and Simplicity

- **Simplest solution wins** - Don't be clever. Be clear.
- **If you can't explain it simply, rewrite it** - Complex code is a bug waiting to happen
- **Vertical whitespace matters** - Group related code, separate concerns with blank lines
- **Comments explain WHY, not WHAT** - Code should be self-documenting for what it does
- **Short functions** - If it doesn't fit on screen, it's too long
- **Early returns** - Reduce nesting, exit early for edge cases
- **Consistent patterns** - Same problem, same solution across codebase

### Avoid Over-Engineering

- **YAGNI** - You Aren't Gonna Need It. Don't build for hypothetical futures.
- **No premature abstraction** - Three similar things before you abstract
- **No unnecessary layers** - Don't add indirection without clear benefit
- **No gold plating** - Solve the actual problem, not problems you imagine
- **Scope creep is failure** - If it's not in the issue, it's not in the PR
- **Simple > Perfect** - A working simple solution beats a broken complex one

### Definition of Done Checklist

Before any PR is created, verify:

1. **Issue requirements met** - Re-read the linked issue, check every acceptance criterion
2. **No extra features** - Only what was asked for, nothing more
3. **Build passes** - `npm run build` with no errors
4. **Manually tested** - Actually use the feature in the browser
5. **Console clean** - No errors, no warnings related to changes
6. **Code reviewed against standards** - This entire section
7. **User approval** - Ask before creating PR, ask before merging

### DRY (Don't Repeat Yourself)

- Extract repeated code into reusable functions/components
- Use constants for magic numbers and strings
- Create shared utilities for common operations
- If you copy-paste code, you're doing it wrong

### Single Responsibility

- Each function does ONE thing
- Each component has ONE purpose
- Each file has ONE clear reason to exist
- If a function needs "and" in its description, split it

### Naming Conventions

- Variables: descriptive, camelCase (`currentTrackId`, not `id` or `x`)
- Functions: verb + noun (`fetchLyrics`, `updatePlaybackState`)
- Components: PascalCase, noun-based (`LyricsDisplay`, `PlaylistItem`)
- Booleans: `is`, `has`, `should` prefix (`isPlaying`, `hasError`)
- Constants: SCREAMING_SNAKE_CASE (`MAX_RETRY_COUNT`)

### Code Aesthetics

- **Consistent indentation** - 2 spaces, no tabs
- **Line length** - Max 100 characters
- **Imports organized** - React, external libs, internal modules, types, styles
- **No dead code** - Delete commented-out code (git has history)
- **Logical grouping** - Related code together, blank lines between groups
- **Symmetry** - Similar things should look similar

### React Best Practices

- Hooks at top of component, in consistent order
- No inline function definitions in JSX (extract to useCallback or outside)
- Use TypeScript interfaces for all props
- Destructure props at function signature
- Avoid prop drilling - use context or composition
- No useEffect without cleanup for subscriptions/timers

### State Management

- Minimize state - derive what you can
- Colocate state with where it's used
- useReducer for complex state with multiple sub-values
- Never mutate state directly
- Initialize state correctly (null vs undefined vs empty)

### Error Handling

- Always handle loading, error, and empty states
- Use try/catch for async operations
- Log errors with context
- Show user-friendly error messages
- AbortController for cancelable requests

### TypeScript

- No `any` type (use `unknown` if truly unknown)
- Define interfaces for all data shapes
- Use union types for finite options
- Export types from a central location

---

## Front-End Design Aesthetic

This project uses a specific visual language. All UI must follow these principles.

### Color Palette

- **Primary background**: `--bg-primary` (dark)
- **Panel background**: `--bg-panel` (slightly lighter)
- **Elevated elements**: `--bg-elevated` (buttons, cards)
- **Accent color**: `--copper` family (copper, copper-light, copper-dark, copper-glow)
- **Text**: `--text-primary`, `--text-muted`
- **Status**: `--status-live` (green pulse for active indicators)

### Typography

- **Font**: System monospace for technical feel
- **Sizes**: Small (text-xs, text-sm) - this is a dashboard, not a blog
- **Tracking**: Wide letter-spacing for headers (`tracking-wider`, `tracking-wide`)
- **Case**: UPPERCASE for labels and headers
- **Weight**: Medium for headers, normal for body

### Visual Language

- **Industrial/technical aesthetic** - Like a control room or audio equipment
- **Copper accents** - Warm metallic tone as highlight color
- **Border-based structure** - `border-[var(--copper-border)]` defines sections
- **Minimal decoration** - Function over form
- **Corner brackets** - Decorative SVG corners suggest "targeting" or "framing"
- **Pulse animations** - Subtle status-pulse for live indicators (2s ease-in-out)

### Layout Principles

- **Three-panel layout** - Left (source), Center (waveform bridge), Right (registry)
- **Dense information display** - Dashboard, not landing page
- **Responsive** - Stack vertically on mobile, horizontal on desktop
- **Fixed widths where appropriate** - Left panel 380px, center 140px
- **Overflow handling** - Scrollable sections, not expanding containers

### Component Patterns

- **Section headers**: `text-xs font-medium tracking-wider text-[var(--text-muted)]` with `//` copper separator
- **Buttons**: Small, uppercase, bordered, subtle hover states
- **Status indicators**: Small dots with pulse animation
- **Tables**: Minimal, no heavy borders, alternating subtle backgrounds

### Animation Guidelines

- **Subtle over flashy** - 2s duration for ambient animations
- **Ease-in-out** - Smooth transitions, no jarring
- **Purpose-driven** - Animation indicates state (playing, live, syncing)
- **No unnecessary motion** - If it doesn't communicate something, don't animate it

---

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
| `src/app/api/currently-playing/route.ts` | Currently playing track from Spotify |
| `src/app/api/lyrics/route.ts` | Lyrics from LRCLIB API |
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

## Current Status (December 2025)

### Reverted to Embedded Spotify Player

The custom Spotify Web Playback SDK player has been removed and replaced with the standard Spotify embedded iframe player. This decision was made because:

1. Web Playback SDK requires Spotify Premium
2. Token scope issues were blocking the "Listen Here" button
3. Complex state management wasn't providing enough value
4. Embedded player "just works" without authentication headaches

**Spotify API access is kept** for potential static lyrics display in the future.

### Files Deleted

**Custom Spotify Player:**
- `src/app/components/SpotifyPlayer.tsx` - DELETED
- `src/hooks/useSpotifyPlayer.ts` - DELETED
- `src/lib/spotify-player.ts` - DELETED

**Synced Lyrics (from earlier cleanup - replaced with static):**
- `src/app/components/Lyrics.tsx` - DELETED (replaced with StaticLyrics)
- `src/hooks/useLyrics.ts` - DELETED
- `src/hooks/useFetchLyrics.ts` - DELETED
- `src/hooks/useLyricSync.ts` - DELETED
- `src/app/components/SyncedLyrics.tsx` - DELETED
- `src/app/components/LyricsPanel.tsx` - DELETED
- `src/lib/lrclib.ts` - DELETED (API now in route.ts)
- `src/lib/genius.ts` - DELETED
- All lyrics tests - DELETED

**New Static Lyrics:**
- `src/app/api/lyrics/route.ts` - LRCLIB API endpoint (recreated)
- `src/app/components/StaticLyrics.tsx` - Simple text display component

### Dashboard Current State

- Left panel: Embedded Spotify playlist iframe (352px height)
- Lyrics section: Static lyrics display from LRCLIB API (plain text, not synced)
- Lyrics sync: Uses `/api/currently-playing` to poll Spotify's currently-playing API every 5 seconds
- Waveform: Simple pulsing copper line connecting left and right panels
- Right panel: Domain registry and logs unchanged

---

## Open Issues

| # | Priority | Description |
|---|----------|-------------|
| **#64** | LOW | BPM-driven waveform animation using Spotify audio features |
| **#62** | MEDIUM | audio-features API returns 404 |
| **#61** | LOW | Implement highlighted lyrics using react-karaoke-lyric (optional enhancement) |
| **#42** | LOW | Rebrand: Change site name to Audio Queendom |
| **#25** | MEDIUM | Manual domain management |

---

## Commands

```bash
npm run build          # Build and check for errors
npm run test:ci        # Run tests
npm run dev            # Local development
```
