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

### GitHub Issues ALWAYS Come First

**GitHub issues define acceptance criteria.** Before starting any significant work:
1. Check existing issues for context and requirements
2. Create new issues if they don't exist
3. Issues define what "done" looks like - reference them in PRs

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
- **No tech debt** - Complete work fully before moving on; new code needs tests, docs, and cleanup

### Definition of Done

Before any PR:

1. Issue requirements met (re-read acceptance criteria)
2. No extra features added
3. `npm run build` passes
4. `npm run lint` passes
5. `npm run test:ci` passes
6. AI must verify changes work:
   - Run `npm run dev` and test affected features
   - Test API endpoints with `curl` if applicable
   - Check console for errors/warnings
7. User approval obtained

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

### API Error Handling

All API routes use consistent error handling via `src/lib/logger.ts`:

```typescript
import { logError } from "@/lib/logger";

// In catch blocks:
catch (error) {
  await logError("POST /api/route-name", error, { contextData });
  return NextResponse.json({ error: message }, { status: 500 });
}
```

**HTTP Status Codes:**

| Code | Usage |
|------|-------|
| 400 | Validation errors (missing params, invalid input) |
| 401 | Authentication failures |
| 404 | Resource not found |
| 409 | Conflict (e.g., domain already managed) |
| 429 | Rate limited (include `Retry-After` header) |
| 500 | Internal server error |
| 502 | Upstream API failure (e.g., NameSilo registration failed) |
| 503 | Service unavailable (e.g., sync in progress) |

**Debug Mode:** Set `DEBUG_MODE=true` to include stack traces in logs.

---

## Testing Standards

### Core Principles

1. **Prefer real code over mocks** - Mocks hide bugs, real code catches them
2. **Mock only at system boundaries** - External APIs, databases, file system
3. **Every assertion must be specific** - No `.not.toBe()`, no `.toHaveBeenCalled()` without params
4. **v8 ignore is a last resort** - Used only for truly unreachable code

### When to Use Real vs Mock

| Scenario | Approach |
|----------|----------|
| Read-only API calls | **Real** - Catches format changes |
| Costly operations ($) | **Mock** - Don't spend money in tests |
| State mutations | **Mock** - Don't pollute production |
| Error handling paths | **Mock only the throwing function** |
| Timeout-dependent code | **Mock timers** (vi.useFakeTimers) |

### Read-Only External API Operations (Use Real)

| Service | Safe to call (read-only) |
|---------|--------------------------|
| Spotify | Playlist fetch, currently playing, audio features |
| NameSilo | Availability check, list domains, get DNS records |
| Vercel | Get domain status, list domains |
| Supabase | SELECT queries |
| ReccoBeats | Track lookup, audio features |

### Must Mock (writes, costs money, or mutates state)

| Service | Must mock |
|---------|-----------|
| NameSilo | `registerDomain()` (costs $1-5!), DNS record modifications |
| Vercel | `addDomainToProject()`, `verifyDomain()`, domain removal |
| Supabase | INSERT, UPDATE, DELETE operations |

### Mocking Strategy

**Minimal mocking:** Mock the specific function that fails, keep everything else real.

```typescript
// BAD: Mock everything
vi.mock("@/lib/supabase");
vi.mock("@/lib/namesilo");
vi.mock("@/lib/vercel");

// GOOD: Mock only what throws
vi.mocked(disableDomain).mockRejectedValueOnce(new Error("DB error"));
// Everything else uses real implementations
```

### Test Quality Rules

Tests must verify **specific** behavior:

```typescript
// BAD - passes when broken
expect(mockDb.insert).toHaveBeenCalled();
expect(response.status).not.toBe(401);

// GOOD - fails when broken
expect(mockDb.insert).toHaveBeenCalledWith({ id: "sync", locked_by: "lock-123" });
expect(response.status).toBe(200);
expect(json.success).toBe(true);
```

### v8 Ignore Rules (STRICT)

Only use `v8 ignore` for code that is **provably unreachable**:

| Allowed | NOT Allowed |
|---------|-------------|
| `instanceof Error ? x : String(e)` (JS rarely throws non-Errors) | Catch blocks (can be tested with mocks) |
| Timeout callbacks with external dependencies | Code that "seems hard to test" |
| Type guards that TypeScript enforces | Defensive code that could actually execute |

**Format:** `/* v8 ignore next -- @preserve [specific reason] */`

### Running Tests

```bash
npm test           # Watch mode
npm run test:ci    # Single run with coverage
```

### Pre-commit Hooks (Husky)

All commits are automatically linted and formatted via Husky pre-commit hooks:

```bash
npm run lint && npm run format:check
```

This runs on staged `.ts` and `.tsx` files via lint-staged. If linting fails, the commit is blocked.

**To bypass in emergencies:** `git commit --no-verify` (use sparingly)

### ESLint Async Safety

Two critical rules enforce proper async handling:

| Rule | What it catches |
|------|-----------------|
| `@typescript-eslint/no-floating-promises` | Promises without `await` or `.catch()` |
| `@typescript-eslint/no-misused-promises` | Async functions passed to void-returning callbacks |

**Fix patterns:**
```typescript
// BAD: Floating promise
handleAction("refresh");

// GOOD: Explicitly mark as fire-and-forget
void handleAction("refresh");

// BAD: Async in onClick (returns Promise, not void)
onClick={async () => await doSomething()}

// GOOD: Wrap in void or sync function
onClick={() => void doSomething()}
```

### CI Build Verification

The CI workflow runs `npm run build` and fails if "Dynamic server usage" warnings are detected.

Routes using `searchParams`, `cookies`, or `headers` must declare:
```typescript
export const dynamic = "force-dynamic";
```

Without this declaration, Next.js may statically analyze the route incorrectly, causing runtime errors.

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
| `src/lib/auth.ts` | Shared API authentication |
| `src/lib/logger.ts` | Centralized error logging |

### Database Tables (Supabase)

| Table | Purpose |
|-------|---------|
| `domains` | Registered domains with Vercel status |
| `sync_state` | Last sync timestamp, playlist snapshot |
| `daily_spend` | Budget tracking |
| `sync_locks` | Prevents concurrent syncs (5 min timeout) |
| `sync_logs` | Real-time dashboard logging |
| `playlist_cache` | Cached playlist (avoids rate limits) |
| `spotify_tokens` | Auto-rotating Spotify access tokens |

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
10. Set A record to Vercel IP (see `src/lib/constants.ts`)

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

## Manual Domain Management (#25) ✅ IMPLEMENTED

### User Stories (All Complete)

#### US-1: Check Domain Availability
**As a** dashboard user, **I want to** check if a domain is available for purchase, **so that** I can see the price and decide whether to buy it.

**Acceptance Criteria:**
- Click "Check" button or type `/check <domain>`
- Enter domain name (e.g., `cooldomain`)
- See availability status, price, and premium indicator
- If available: see Purchase/Cancel buttons inline
- If unavailable: see clear message why (taken, already managed)
- All checks logged with timestamps

#### US-2: Purchase New Domain
**As a** dashboard user, **I want to** purchase an available domain directly from the dashboard, **so that** I don't have to use CLI scripts or external tools.

**Acceptance Criteria:**
- After successful availability check, click "Purchase" button
- Option to override budget limits via checkbox
- Domain registered on NameSilo automatically
- Domain added to Vercel project automatically
- Domain appears in domain table with "pending" status
- Success/failure logged in real-time
- Manual domains do NOT require track association

#### US-3: Add Existing NameSilo Domain
**As a** dashboard user, **I want to** add a domain I already own on NameSilo, **so that** I can deploy it through the dashboard without re-purchasing.

**Acceptance Criteria:**
- Click "Add" button or type `/add <domain>`
- Enter domain name I already own
- System verifies ownership via NameSilo API
- If owned: domain added to Vercel + database (cost = $0)
- If not owned: clear error message
- Domain appears in table and starts Vercel verification

#### US-4: Disable/Enable Domain
**As a** dashboard user, **I want to** disable a domain to block access, **so that** visitors get a 404 instead of the site content.

**Acceptance Criteria:**
- Click actions menu (⋮) on any domain row
- Select "Disable" to block access (returns 404)
- Select "Enable" to restore access
- Status updates immediately in domain table
- Action logged with timestamp

#### US-5: Set Domain Redirect
**As a** dashboard user, **I want to** redirect a domain to another URL, **so that** visitors are sent elsewhere instead of seeing site content.

**Acceptance Criteria:**
- Click actions menu (⋮) on any domain row
- Select "Set Redirect"
- Enter target URL (validated)
- Domain returns 302 redirect to that URL
- Can clear redirect to restore normal behavior
- Redirect status shown in domain table

#### US-6: View DNS Details
**As a** dashboard user, **I want to** see DNS configuration for a domain, **so that** I can troubleshoot verification issues.

**Acceptance Criteria:**
- Click actions menu (⋮) on any domain row
- Select "View DNS"
- See: TXT verification record, A record, current IP, expected IP
- See verification status (pending/verified)
- See any error messages

#### US-7: Help/Actions Reference
**As a** dashboard user, **I want to** see what actions are available, **so that** I don't have to memorize commands.

**Acceptance Criteria:**
- Click "Help" button or type `/help`
- See list of available commands with descriptions
- Shows: `/check`, `/add`, `/remove`, `/refresh`, `/help`

#### US-8: Remove Domain from System
**As a** dashboard user, **I want to** remove a domain from the dashboard, **so that** it no longer appears in the registry (but stays in NameSilo).

**Acceptance Criteria:**
- Click actions menu (⋮) → "Remove from system"
- Confirmation prompt before removal
- Domain removed from Supabase (not from NameSilo account)
- Domain no longer appears in domain table

#### US-9: Refresh DNS Status
**As a** dashboard user, **I want to** force a DNS/verification refresh, **so that** I can see updated status without waiting for auto-sync.

**Acceptance Criteria:**
- Click actions menu (⋮) → "Refresh status" or type `/refresh <domain>`
- System re-checks Vercel verification status
- System re-checks DNS A record
- Updated status appears in domain table and log

### UI Design: CLI-Style Log Panel

```
┌────────────────────────────────────────────────┬──────────┐
│ LOG:                                           │ ACTIONS  │
├────────────────────────────────────────────────┤──────────┤
│ 12:34:01 [INFO] Sync complete. 2 domains live  │          │
│ 12:34:15 > /check cooldomain                   │  [🔍]    │
│ 12:34:15 [INFO] Checking cooldomain.online...  │  Check   │
│ 12:34:16 [SUCCESS] Available! $2.99/yr         │          │
│ 12:34:16 [PROMPT] Purchase? (y/n/override)     │  [➕]    │
│ 12:34:18 > y                                   │  Add     │
│ 12:34:19 [INFO] Registering cooldomain.online  │          │
│ 12:35:00 [SUCCESS] Registered & deployed!      │  [❓]    │
│                                                │  Help    │
├────────────────────────────────────────────────┤          │
│ > cooldomain.online                            │          │
│   (grayed TLD auto-suggestion)                 │          │
└────────────────────────────────────────────────┴──────────┘
```

### Key Behaviors
- **Command Input**: Always visible at bottom with `>` prompt
- **Icon Buttons**: Shortcuts that type command + hit Enter for user
- **Auto-complete**: Inline grayed `.online` suggestion, Tab/Enter to accept
- **Domain Table Actions**: Three-dot dropdown menu (⋮)

### Implementation Details

| Component | File |
|-----------|------|
| Command parser hook | `src/hooks/useCommandParser.ts` |
| Log panel component | `src/app/components/CommandLogPanel.tsx` |
| Domain actions menu | `src/app/components/DomainActionsMenu.tsx` |
| Check API | `src/app/api/domains/check/route.ts` |
| Purchase API | `src/app/api/domains/purchase/route.ts` |
| Add existing API | `src/app/api/domains/add-existing/route.ts` |
| Disable API | `src/app/api/domains/[domain]/disable/route.ts` |
| Redirect API | `src/app/api/domains/[domain]/redirect/route.ts` |
| DNS API | `src/app/api/domains/[domain]/dns/route.ts` |
| Refresh API | `src/app/api/domains/[domain]/refresh/route.ts` |
| Remove API | `src/app/api/domains/[domain]/remove/route.ts` |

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
npm run lint                          # Run ESLint
npm run format                        # Format code with Prettier
npm run format:check                  # Check formatting (for CI)
npm run list-domains                  # List all registered domains
npm run disable-domain <domain>       # Block a domain (404)
npm run enable-domain <domain>        # Re-enable a domain
npm run redirect-domain <domain> <url> # Set redirect
```

### Supabase Migrations

Migrations are stored in `supabase/migrations/`. To apply them:

```bash
# Check migration status
supabase migration list

# Push new migrations to remote database
supabase db push

# If old migrations fail (tables already exist), mark them as applied first:
supabase migration repair --status applied 20251210000000 20251210000001 ...

# Then push only new migrations
supabase db push

# Dry run to preview changes
supabase db push --dry-run

# Force push all migrations (use with caution)
supabase db push --include-all
```

**Creating new migrations:**
```bash
# Create timestamped migration file
supabase migration new my_migration_name
# Edit: supabase/migrations/YYYYMMDDHHMMSS_my_migration_name.sql
```

**Migration Workflow:**
1. Create timestamped migration file in `supabase/migrations/`
2. Also add the table definition to `supabase/schema.sql` for documentation
3. Run `supabase db push` to apply to remote
4. Schema.sql serves as the consolidated reference for all tables

**Docs:** [Supabase CLI Migrations](https://supabase.com/docs/reference/cli/supabase-db-push)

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

**Spotify Token Management:**

Tokens auto-rotate via Supabase (`spotify_tokens` table). Manual OAuth is only needed for:
- Initial setup
- Adding new scopes
- Recovery after 6+ months of inactivity

**Manual OAuth Flow (if needed):**

1. **Generate auth URL** (replace CLIENT_ID):
```
https://accounts.spotify.com/authorize?client_id=CLIENT_ID&response_type=code&redirect_uri=https://httpbin.org/anything&scope=streaming%20user-read-playback-state%20user-modify-playback-state%20user-read-currently-playing%20playlist-read-private
```

2. **Authorize and copy code** from the redirect URL (`?code=...`)

3. **Exchange for refresh token:**
```bash
curl -X POST https://accounts.spotify.com/api/token \
  -d "grant_type=authorization_code&code=CODE&redirect_uri=https://httpbin.org/anything&client_id=CLIENT_ID&client_secret=CLIENT_SECRET"
```

4. **Update `SPOTIFY_REFRESH_TOKEN`** in Vercel env vars (used as fallback)

Required scopes: `streaming`, `user-read-playback-state`, `user-modify-playback-state`, `user-read-currently-playing`, `playlist-read-private`

**Add Funds to NameSilo:**
Go to <https://www.namesilo.com> and add account balance.

### Target Project Setup

The target Vercel project (separate repo) must implement blocking middleware. See `templates/middleware-blocking.ts` for a template.
