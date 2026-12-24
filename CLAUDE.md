# Audio Queendom - AI Assistant Guidelines

## Project Overview

Monitors a Spotify playlist and registers a domain for the **most recent track** (first 5 chars + .online), then attaches it to a Vercel project. Runs every 15 minutes via GitHub Actions.

**URLs:** [Production](https://fl-server-site.vercel.app) | [GitHub](https://github.com/Glass-Finch/fl-server-site)

---

## CRITICAL RULES

### NEVER Do These

| Action | Why |
|--------|-----|
| Commit or merge with no issue attached | Every PR references an issue (see Git & Issues) |
| Push/merge to main directly | Always use PRs via `gh pr merge` |
| Deploy to production | No `vercel --prod` commands |
| Skip tests | ALL tests must run |
| Write tests without credentials | Ensure .env.local has ALL keys first |
| Create duplicate issues | Search existing issues (open AND closed) first |
| Document problems instead of fixing | Fix the issue, don't add JSDoc warnings |
| Assume "continue" means "deploy" | Continue = continue task, not deploy |

### Credentials (CRITICAL)

Before writing ANY code that uses external APIs:
1. Check `.env.example` for required variables
2. Verify ALL variables exist in `.env.local` with real values (not placeholders)
3. Run integration tests to confirm credentials work
4. If a credential is missing, STOP and get it before proceeding

**Tests that skip due to missing credentials are USELESS.** A test that never runs catches zero bugs.

### Git & Issues

```text
1. Find or open the issue for the work
2. Work on dev/feature branch
3. Make changes, run tests
4. Commit, push, open a PR that references the issue ("Closes #N")
5. Merge the PR via `gh pr merge`
```

**Claude may merge its own pull requests, without asking first, as long as an issue is attached to the PR.** No issue, no merge: open or find the issue first. Reverts are the safety net.

**Issue hygiene:** One unit of work = one issue. Update existing issues instead of creating duplicates. Reopen closed issues if needed.

### Behavioral

- **Fail fast** - If a fix doesn't work after 1-2 attempts, offer alternatives
- **Don't defend your code** - If user wants a different approach, do it immediately
- **Be honest** - Never say "definitely fixed" or "this will work"
- **Search before saying "impossible"** - APIs exist for almost everything
- **Respect token costs** - Don't waste tokens arguing or over-explaining

---

## Quick Reference

**Target Project ID:** `prj_w1a2VNC6ucZ3Rsxp5chJsCA7gTGT`

### CLI Commands

```bash
npm run build              # Build and type-check
npm run dev                # Local development
npm run lint               # ESLint
npm run format             # Prettier format
npm run format:check       # Check formatting

# Testing (see Testing section for details)
npm run test:ci            # Unit tests (safe to run frequently)
npm run test:integration   # Integration tests (uses Fixie quota!)
npm run test:e2e           # E2E tests (Playwright)

# Domain management
npm run list-domains                  # List all domains
npm run disable-domain <domain>       # Block domain (404)
npm run enable-domain <domain>        # Re-enable domain
npm run redirect-domain <domain> <url> # Set redirect
```

### Common Tasks

**Manual sync:** `gh workflow run sync.yml --repo Glass-Finch/fl-server-site`

**Change the playlist:** Set `SPOTIFY_PLAYLIST_ID` in Vercel env vars (production and preview), then ship a merge so a new deployment picks it up. Env changes do not reach a running deployment. Changed 12/23/2026 to the owner's playlist "love ʞɔnɟ" after Spotify began answering 404 for the old one.

**Enable real registration:** Set `DRY_RUN=false` in Vercel env vars.

**Add funds:** Go to <https://www.namesilo.com> and add account balance.

**Supabase migrations:**
```bash
supabase migration list        # Check status
supabase db push               # Push migrations
supabase db push --dry-run     # Preview changes
supabase migration new <name>  # Create new migration
```

**Check sync status:**
```bash
curl -s https://fl-server-site.vercel.app/api/sync -X POST -H "Authorization: Bearer $SYNC_SECRET"
```

**Spotify tokens:** Auto-rotate via Supabase (`spotify_tokens` table). If the refresh token is revoked (sync fails with `invalid_grant`), tap **Reconnect Spotify** in the dashboard header (it opens <https://fl-server-site.vercel.app/reconnect>), approve on Spotify, paste the page Spotify sends you to, save. An account that is not the playlist's owner is refused; if Spotify will not show the playlist, it saves with a warning (#218, #222). The terminal steps below are the fallback, and a token set that way must also replace the `spotify_tokens` row, which is read before the env var:
1. Auth URL: `https://accounts.spotify.com/authorize?client_id=CLIENT_ID&response_type=code&redirect_uri=https://httpbin.org/anything&scope=streaming%20user-read-playback-state%20user-modify-playback-state%20user-read-currently-playing%20playlist-read-private`
2. Copy code from redirect URL
3. Exchange: `curl -X POST https://accounts.spotify.com/api/token -d "grant_type=authorization_code&code=CODE&redirect_uri=https://httpbin.org/anything&client_id=CLIENT_ID&client_secret=CLIENT_SECRET"`
4. Update `SPOTIFY_REFRESH_TOKEN` in Vercel

### Configuration

| Variable | Purpose | Default |
|----------|---------|---------|
| `DRY_RUN` | Disable real registration | `true` |
| `MAX_COST_PER_DOMAIN_USD` | Max price per domain | $5 |
| `MAX_DAILY_SPEND_USD` | Daily budget limit | $20 |
| `MAX_DAILY_DOMAINS` | Max domains per day | 10 |

---

## How to Work

### Approach: Explore → Plan → Code → Commit

1. **Explore** - Read relevant files first, understand context
2. **Plan** - Outline approach for complex tasks, get approval
3. **Code** - Small, testable increments
4. **Test** - Run tests after each change
5. **Commit** - On a branch, in a PR that references the issue

### Issues Define Scope

Before starting work:
1. Check existing issues for requirements
2. Issues define "done" - reference them in PRs
3. If it's not in the issue, it's not in the PR

### Definition of Done

Before any PR:
1. Issue requirements met (re-read AC)
2. No extra features added
3. `npm run build` passes
4. `npm run lint` passes
5. `npm run test:ci` passes
6. Issue attached to the PR

### Code Principles

- **Simplest solution wins** - Don't be clever, be clear
- **YAGNI** - Don't build for hypothetical futures
- **Early returns** - Reduce nesting, exit early
- **No tech debt** - Complete work fully; new code needs tests

### Naming

| Type | Convention | Example |
|------|------------|---------|
| Variables | camelCase | `currentTrackId` |
| Functions | verb + noun | `fetchLyrics` |
| Components | PascalCase | `SpotifyPlayer` |
| Booleans | is/has/should | `isPlaying` |
| Constants | SCREAMING_SNAKE | `MAX_RETRY_COUNT` |

### TypeScript

- No `any` (use `unknown`)
- Interfaces for all data shapes
- Union types for finite options

### API Error Handling

```typescript
catch (error) {
  await logError("POST /api/route-name", error, { contextData });
  return NextResponse.json({ error: message }, { status: 500 });
}
```

| Code | Usage |
|------|-------|
| 400 | Validation errors |
| 401 | Auth failures |
| 404 | Not found |
| 409 | Conflict |
| 429 | Rate limited |
| 500 | Internal error |
| 502 | Upstream API failure |
| 503 | Service unavailable |

---

## Testing

### Core Principles

1. **Prefer real code over mocks** - Mocks hide bugs
2. **Mock only at system boundaries** - External APIs, databases
3. **Specific assertions** - No `.not.toBe()`, no `.toHaveBeenCalled()` without params

### Real vs Mock

| Scenario | Approach |
|----------|----------|
| Read-only API calls | **Real** - Catches format changes |
| Costly operations ($) | **Mock** - Don't spend money |
| State mutations | **Mock** - Don't pollute production |
| Error paths | **Mock only the throwing function** |

**Safe to call (read-only):**

| Service | Operations |
|---------|------------|
| Spotify | Playlist fetch, currently playing, audio features |
| NameSilo | Availability check, list domains, get DNS |
| Namecheap | List domains, get DNS, verify ownership |
| Vercel | Get domain status |
| Supabase | SELECT queries |
| ReccoBeats | Track lookup, audio features |

**Must mock:**

| Service | Operations |
|---------|------------|
| NameSilo | `registerDomain()` (costs $!), DNS mods |
| Namecheap | `addDnsRecord()`, `setVercelARecord()` |
| Vercel | `addDomainToProject()`, `verifyDomain()` |
| Supabase | INSERT, UPDATE, DELETE |
| Resend | `sendEmail()` (email notifications) |

**If a test uses mocks when it could use real code, it's a bad test.**

### Mocking Strategy

Mock the specific function that fails, keep everything else real:

```typescript
// BAD: Mock everything
vi.mock("@/lib/supabase");
vi.mock("@/lib/namesilo");

// GOOD: Mock only what throws
vi.mocked(disableDomain).mockRejectedValueOnce(new Error("DB error"));
```

### Test Quality

```typescript
// BAD
expect(mockDb.insert).toHaveBeenCalled();
expect(response.status).not.toBe(401);

// GOOD
expect(mockDb.insert).toHaveBeenCalledWith({ id: "sync", locked_by: "lock-123" });
expect(response.status).toBe(200);
```

### Running Tests

- **Unit** (`*.test.ts`): `npm run test:ci` - Safe to run frequently
- **Integration** (`*.integration.test.ts`): `npm run test:integration` - Uses Fixie quota (2500/month)
- **E2E**: `npm run test:e2e` - Playwright

**Pre-commit hook runs:** lint → format:check → test:ci → test:integration → test:e2e

Bypass: `git commit --no-verify` (emergencies only)

### v8 Ignore

Only for **provably unreachable** code:

| Allowed | NOT Allowed |
|---------|-------------|
| `instanceof Error ? x : String(e)` | Catch blocks (test with mocks) |
| Timeout callbacks with external deps | Code that "seems hard to test" |
| Type guards TypeScript enforces | Defensive code that could execute |

Format: `/* v8 ignore next -- @preserve [reason] */`

### ESLint Async Rules

| Rule | Catches |
|------|---------|
| `no-floating-promises` | Promises without `await` or `.catch()` |
| `no-misused-promises` | Async functions in void-returning callbacks |

```typescript
// BAD: Floating promise       // GOOD
handleAction("refresh");       void handleAction("refresh");

// BAD: Async onClick          // GOOD
onClick={async () => ...}      onClick={() => void doSomething()}
```

### CI Build

Routes using `searchParams`, `cookies`, or `headers` must declare:
```typescript
export const dynamic = "force-dynamic";
```

---

## Architecture

```text
GitHub Actions (15 min cron)
         │
         ▼
    /api/sync ──────┬──────┬──────┬──────► Supabase
                    │      │      │
                    ▼      ▼      ▼
              Spotify  Registrar  Vercel
              (tracks)  (DNS)    (attach)
                          │
                    ┌─────┴─────┐
                    ▼           ▼
                NameSilo   Namecheap
```

### Key Files

| File | Purpose |
|------|---------|
| `src/app/api/sync/route.ts` | Main sync endpoint |
| `src/lib/spotify.ts` | Spotify API client |
| `src/lib/spotify-reconnect.ts` | Approval link + code parsing for `/reconnect` |
| `src/lib/namesilo.ts` | Domain registration, DNS |
| `src/lib/namecheap.ts` | DNS management |
| `src/lib/registrar.ts` | Unified registrar abstraction |
| `src/lib/vercel.ts` | Vercel domain setup |
| `src/lib/supabase.ts` | Database operations |
| `src/lib/budget.ts` | Spending limits |
| `src/lib/auth.ts` | Shared API authentication |
| `src/lib/logger.ts` | Centralized error logging |
| `src/lib/notifications.ts` | Email notifications via Resend |

### Database Tables

| Table | Purpose |
|-------|---------|
| `domains` | Registered domains with Vercel status |
| `sync_state` | Last sync timestamp, playlist snapshot |
| `daily_spend` | Budget tracking |
| `sync_locks` | Prevents concurrent syncs (5 min timeout) |
| `sync_logs` | Real-time dashboard logging |
| `playlist_cache` | Cached playlist |
| `spotify_tokens` | Auto-rotating access tokens |

### Domain Registration Flow

1. Sync triggered → get most recent track
2. Generate candidates: `trackname` → `track.online`, `track9.online`
3. Check availability, register under budget via NameSilo
4. Add to Vercel → get TXT verification
5. Add TXT record, verify, set A record to Vercel IP

---

## Features

### Manual Domain Management

**Commands:**
- `/check <domain>` - Check availability and price
- `/add <domain> [registrar]` - Add existing domain (ns, nc)
- `/remove <domain>` - Remove from system
- `/refresh <domain>` - Force refresh status
- `/help` - Show help

**Menu actions (⋮):** Disable/Enable, Set Redirect, View DNS, Remove

**Files:** `src/hooks/useCommandParser.ts`, `src/app/components/DomainActionsMenu.tsx`

See [GitHub Issue #25](https://github.com/Glass-Finch/fl-server-site/issues/25) for detailed requirements.

### Waveform Visualization

Canvas-based rolling waveform using ReccoBeats for BPM/energy data.

**Files:** `src/lib/reccobeats.ts`, `src/app/components/WaveformVisualizer.tsx`

### Design System

Industrial/technical aesthetic with copper accents.
- **Colors:** `--bg-primary`, `--copper`, `--text-muted`
- **Typography:** System monospace, text-xs/sm, uppercase headers
- **Layout:** Three-panel (left 380px, center 140px, right flex)

---

## Past Incidents

| Incident | Lesson |
|----------|--------|
| Direct merge to main | NEVER `git merge` to main. Always PRs via `gh pr merge` |
| Unauthorized deployments | Never deploy by hand; changes ship through an issue-linked PR |
| Defending broken code | Switch approaches immediately when asked |
| Weak test assertions | Use specific expected values |
| Tests skipping silently | Ensure .env.local complete BEFORE writing tests |
| Mocks hiding bugs | Use real APIs for read-only operations |
