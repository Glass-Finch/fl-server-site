# Audio Queendom - AI Assistant Guidelines

## Project Overview

Monitors a Spotify playlist and registers a domain for the **most recent track** (first 5 chars + .online), then attaches it to a Vercel project. Runs every 5 minutes via GitHub Actions.

**URLs:** [Production](https://fl-server-site.vercel.app) | [GitHub](https://github.com/Glass-Finch/fl-server-site)

---

## CRITICAL RULES

### NEVER Do These (Hard Rules)

| Action | Why |
|--------|-----|
| Commit without asking | User must approve all commits |
| Create/merge PR without asking | User reviews and merges |
| Deploy to production | No `vercel --prod` or deploy commands |
| Push to main branch | Always use dev/feature branches |
| Assume "continue" means "deploy" | Continue = continue task, not deploy |

### Git Workflow

```text
1. Work on dev/feature branch
2. Make changes
3. Ask: "Should I commit?"  → Wait for yes
4. Ask: "Should I create a PR?" → Wait for yes
5. STOP. User reviews and merges.
```

### Behavioral Guidelines

- **Fail fast** - If a fix doesn't work after 1-2 attempts, offer alternatives or ask to scrap it
- **Don't defend your code** - If user wants a different approach, do it immediately
- **Be honest about uncertainty** - Never say "definitely fixed" or "this will work"
- **Search before saying "impossible"** - APIs exist for almost everything
- **Respect token costs** - Don't waste tokens arguing or over-explaining

---

## AI-Assisted Development Workflow

### Recommended Approach: Explore → Plan → Code → Commit

1. **Explore** - Read relevant files first, understand context before writing
2. **Plan** - For complex tasks, outline approach and get approval
3. **Code** - Implement in small, testable increments
4. **Test** - Run tests after each change, verify manually
5. **Commit** - Only after user approval

### Prompting Best Practices

- **Be specific** - "Add tests for the edge case where user is logged out" > "add tests"
- **Provide context** - Share relevant code, screenshots, or file paths
- **Break down large tasks** - Request outlines before full implementations
- **Ask for edge cases** - "What could break this?" before integrating

### Treat AI as Junior Developer

AI can produce solid code but lacks deep project context. Always:

- Review all output before committing
- Run your own tests
- Make final architectural decisions
- Challenge suggestions that seem off

---

## Code Standards

### Core Principles

- **Simplest solution wins** - Don't be clever, be clear
- **YAGNI** - Don't build for hypothetical futures
- **Scope = Issue** - If it's not in the issue, it's not in the PR
- **Early returns** - Reduce nesting, exit early for edge cases

### Definition of Done

Before any PR:

1. Issue requirements met (re-read acceptance criteria)
2. No extra features added
3. `npm run build` passes
4. Manually tested in browser
5. Console clean (no errors/warnings from changes)
6. User approval obtained

### Naming Conventions

| Type | Convention | Example |
|------|------------|---------|
| Variables | camelCase, descriptive | `currentTrackId` |
| Functions | verb + noun | `fetchLyrics` |
| Components | PascalCase | `SpotifyPlayer` |
| Booleans | is/has/should prefix | `isPlaying` |
| Constants | SCREAMING_SNAKE | `MAX_RETRY_COUNT` |

### TypeScript

- No `any` type (use `unknown` if needed)
- Define interfaces for all data shapes
- Use union types for finite options

---

## Testing Standards

### Philosophy

- **Real APIs** for read-only operations (catches API format changes)
- **Mock** operations that cost money or modify production state

### What to Mock

| Mock | Real |
|------|------|
| `registerDomain()` - costs $1-5 | Spotify playlist fetch |
| DNS record modifications | NameSilo availability check |
| Vercel domain add/verify | Supabase reads |

### Test Quality Rules (CRITICAL)

Tests must NEVER "automatically pass". Every test must verify SPECIFIC behavior.

**Bad:**

```typescript
expect(mockDb.insert).toHaveBeenCalled();     // Doesn't verify WHAT
expect(response.status).not.toBe(401);        // Passes on 500 too!
```

**Good:**

```typescript
expect(mockDb.insert).toHaveBeenCalledWith({ id: "sync", locked_by: "lock-123" });
expect(response.status).toBe(200);
expect(json.success).toBe(true);
```

### Running Tests

```bash
npm test           # Watch mode
npm run test:ci    # Single run with coverage
npm run build      # Build check
```

### Current Coverage

| File | Status |
|------|--------|
| `src/lib/spotify.ts` | 100% ✅ |
| `src/lib/supabase.ts` | 100% ✅ |
| `src/app/api/sync/route.ts` | 100% ✅ |
| Other files | See issue #83 |

---

## Architecture

```text
GitHub Actions (5 min cron)
         │
         ▼
    /api/sync ──────┬──────┬──────┬──────► Supabase
                    │      │      │
                    ▼      ▼      ▼
              Spotify  NameSilo  Vercel
              (tracks) (domains) (attach)
```

### Key Files

| File | Purpose |
|------|---------|
| `src/app/api/sync/route.ts` | Main sync endpoint |
| `src/lib/spotify.ts` | Spotify API client |
| `src/lib/namesilo.ts` | Domain registration, DNS |
| `src/lib/vercel.ts` | Vercel domain setup |
| `src/lib/supabase.ts` | Database operations |
| `src/lib/budget.ts` | Spending limits |

### Database Tables (Supabase)

| Table | Purpose |
|-------|---------|
| `domains` | Registered domains with Vercel status |
| `sync_state` | Last sync timestamp, playlist snapshot |
| `daily_spend` | Budget tracking |
| `sync_locks` | Prevents concurrent syncs (5 min timeout) |
| `sync_logs` | Real-time dashboard logging |
| `playlist_cache` | Cached playlist (avoids rate limits) |

### Domain Registration Flow

1. Sync triggered (every 5 min)
2. Get most recent track from Spotify
3. If already processed → done
4. Generate candidates: `trackname` → `track.online`, `track9.online`
5. Check availability via NameSilo
6. Register first available non-premium domain under budget
7. Add to Vercel → get TXT verification
8. Add TXT record via NameSilo
9. Verify with Vercel (retries on subsequent syncs)
10. Set A record to 76.76.21.21 (Vercel)

---

## Configuration

| Variable | Purpose | Default |
|----------|---------|---------|
| `DRY_RUN` | Disable real registration | `true` |
| `MAX_COST_PER_DOMAIN_USD` | Max price per domain | $5 |
| `MAX_DAILY_SPEND_USD` | Daily budget limit | $20 |
| `MAX_DAILY_DOMAINS` | Max domains per day | 10 |

---

## Design System

Dashboard uses industrial/technical aesthetic with copper accents.

- **Colors:** CSS vars `--bg-primary`, `--copper`, `--text-muted`
- **Typography:** System monospace, small sizes (text-xs, text-sm), uppercase headers
- **Layout:** Three-panel (left 380px, center 140px, right flex)

---

## Waveform BPM Integration (Complete)

### Background

Spotify deprecated their audio-features API in late 2024. The waveform visualizer now uses ReccoBeats for BPM/energy data.

### ReccoBeats API

ReccoBeats provides free audio features data using Spotify track IDs. No API key required.

- **Base URL:** `https://api.reccobeats.com`
- **Two-step flow:**
  1. `GET /v1/track?ids=<spotify_id>` → returns ReccoBeats internal UUID
  2. `GET /v1/track/<uuid>/audio-features` → returns audio features
- **Response:** `{ tempo, energy, danceability, ... }`

### Key Files

| File | Purpose |
|------|---------|
| `src/lib/reccobeats.ts` | API client with dual caching (ID + features) |
| `src/lib/reccobeats.test.ts` | 17 unit tests, 100% coverage |
| `src/lib/reccobeats.integration.test.ts` | 3 real API tests |
| `src/app/Dashboard.tsx` | Fetches features on track change |
| `src/app/components/WaveformVisualizer.tsx` | Canvas-based rolling waveform |
| `src/hooks/useAudioAnalyser.ts` | `useSimulatedAudio()` for animation |

### Waveform Visualization

The waveform uses HTML5 Canvas with multi-layer sine waves:
- **3-layer sine waves** for organic rolling effect
- **Lerp interpolation** for smooth play/pause transitions (~500ms)
- **Copper glow effect** (4-16px blur based on intensity)
- **Amplitude:** 5px idle → 25px on beat
- **Roll speed:** Faster when more intense

### Features

- **150ms fade transition** on track change for smooth visual handoff
- **Dual-layer caching:** ID cache + features cache to minimize API calls
- **AbortController:** Proper request cancellation on rapid track changes
- **Graceful fallback:** Returns `{ tempo: 120, energy: 0.5 }` if API fails
- **Idle breathing:** Gentle 4s breathing cycle when not playing

---

## Open Issues

| # | Priority | Description |
|---|----------|-------------|
| #89 | LOW | Mobile waveform display |
| #83 | LOW | Test coverage for remaining files |
| #25 | MEDIUM | Manual domain management |

---

## Past Incidents (Learn From These)

### Unauthorized Deployments

AI deployed to production, merged PRs, and pushed to main without permission. **Lesson:** Always ask before commit/PR/deploy. Never assume.

### Defending Broken Code

AI spent 5+ hours trying to fix bugs instead of switching approaches when asked. **Lesson:** When user wants a different approach, do it immediately. Don't defend your code.

### Weak Test Assertions

AI wrote tests with assertions like `not.toBe(401)` that passed even when code was broken. **Lesson:** Every test must verify specific expected behavior with exact assertions.

---

## Quick Reference

**Target Project ID:** `prj_w1a2VNC6ucZ3Rsxp5chJsCA7gTGT`

### CLI Commands

```bash
npm run build                         # Build and check for errors
npm run test:ci                       # Run tests with coverage
npm run dev                           # Local development
npm run list-domains                  # List all registered domains
npm run disable-domain <domain>       # Block a domain (404)
npm run enable-domain <domain>        # Re-enable a domain
npm run redirect-domain <domain> <url> # Set redirect
```

### Common Tasks

**Check Sync Status:**

```bash
curl -s https://fl-server-site.vercel.app/api/sync \
  -X POST \
  -H "Authorization: Bearer $SYNC_SECRET" \
  -H "Content-Type: application/json"
```

**Manual Sync Trigger:**

```bash
gh workflow run sync.yml --repo Glass-Finch/fl-server-site
```

**Enable Real Domain Registration:**
Set `DRY_RUN=false` in Vercel environment variables.

**Refresh Spotify Token:**
Re-authorize via OAuth flow and update `SPOTIFY_REFRESH_TOKEN` in Vercel.

**Add Funds to NameSilo:**
Go to <https://www.namesilo.com> and add account balance.

### Target Project Setup

The target Vercel project (separate repo) must implement blocking middleware. See `templates/middleware-blocking.ts` for a template.
