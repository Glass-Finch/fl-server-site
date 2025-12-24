# Audio Queendom - AI Assistant Guidelines

## Table of Contents
- [Project Overview](#project-overview)
- [CRITICAL RULES](#critical-rules)
- [Quick Reference](#quick-reference) ← CLI commands, common tasks
- [AI-Assisted Development Workflow](#ai-assisted-development-workflow)
- [Code Standards](#code-standards)
- [Testing Standards](#testing-standards)
- [Architecture](#architecture)
- [Configuration](#configuration)
- [Design System](#design-system)
- [Feature Reference](#feature-reference)
- [Past Incidents](#past-incidents)
- [Common Tasks (Extended)](#common-tasks-extended) ← OAuth flow, sync status

---

## Project Overview

Monitors a Spotify playlist and registers a domain for the **most recent track** (first 5 chars + .online), then attaches it to a Vercel project. Runs every 5 minutes via GitHub Actions.

**URLs:** [Production](https://fl-server-site.vercel.app) | [GitHub](https://github.com/Glass-Finch/fl-server-site)

---

## CRITICAL RULES

### NEVER Do These (Hard Rules)

| Action | Why |
|--------|-----|
| Commit directly to main | NEVER. All changes go through PRs |
| Commit without asking | User must approve all commits |
| Merge PR without asking | User must confirm before merge |
| Deploy to production | No `vercel --prod` or deploy commands |
| Push to main branch | Always use dev/feature branches |
| Assume "continue" means "deploy" | Continue = continue task, not deploy |

### Git Workflow

```text
1. Work on dev/feature branch
2. Make changes
3. Ask: "Should I commit?"  → Wait for yes
4. Ask: "Should I create a PR?" → Wait for yes
5. Ask: "Should I merge the PR?" → Wait for yes
6. Merge via `gh pr merge` (NEVER `git merge` to main)
```

**CRITICAL:** "Merge to main" ALWAYS means "create and merge a PR" - NEVER use `git merge` or `git push` directly to main. All merges happen via GitHub PRs with user confirmation.

### Behavioral Guidelines

- **Fail fast** - If a fix doesn't work after 1-2 attempts, offer alternatives or ask to scrap it
- **Don't defend your code** - If user wants a different approach, do it immediately
- **Be honest about uncertainty** - Never say "definitely fixed" or "this will work"
- **Search before saying "impossible"** - APIs exist for almost everything
- **Respect token costs** - Don't waste tokens arguing or over-explaining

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
npm run test:e2e                      # Run E2E tests (Playwright)
npm run test:e2e:ui                   # Run E2E tests with UI
npm run list-domains                  # List all registered domains
npm run disable-domain <domain>       # Block a domain (404)
npm run enable-domain <domain>        # Re-enable a domain
npm run redirect-domain <domain> <url> # Set redirect
```

### Common Tasks

**Manual Sync Trigger:**
```bash
gh workflow run sync.yml --repo Glass-Finch/fl-server-site
```

**Enable Real Domain Registration:**
Set `DRY_RUN=false` in Vercel environment variables.

**Spotify Token Management:**
Tokens auto-rotate via Supabase (`spotify_tokens` table). Manual OAuth only needed for initial setup, adding scopes, or recovery after 6+ months. See full OAuth flow below in Common Tasks (Extended).

**Add Funds to NameSilo:**
Go to <https://www.namesilo.com> and add account balance.

### Supabase Migrations

```bash
supabase migration list              # Check status
supabase db push                     # Push new migrations
supabase db push --dry-run           # Preview changes
supabase migration new <name>        # Create new migration
```

**Docs:** [Supabase CLI Migrations](https://supabase.com/docs/reference/cli/supabase-db-push)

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
| Namecheap | List domains, get DNS records, verify ownership |
| Vercel | Get domain status, list domains |
| Supabase | SELECT queries |
| ReccoBeats | Track lookup, audio features |

### Must Mock (writes, costs money, or mutates state)

| Service | Must mock |
|---------|-----------|
| NameSilo | `registerDomain()` (costs $1-5!), DNS record modifications |
| Namecheap | `addDnsRecord()`, `setVercelARecord()` (DNS modifications) |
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
| `src/lib/namesilo.ts` | Domain registration, DNS (NameSilo) |
| `src/lib/namecheap.ts` | Domain DNS management (Namecheap) |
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

## Feature Reference

### Manual Domain Management

Dashboard supports manual domain operations via CLI-style commands or menu actions.

**Commands:** `/check`, `/add`, `/remove`, `/refresh`, `/help`

**Menu Actions (⋮):** Disable/Enable, Set Redirect, View DNS, Remove

**Key Files:**
- `src/hooks/useCommandParser.ts` - Command parsing
- `src/app/components/CommandLogPanel.tsx` - CLI log panel
- `src/app/components/DomainActionsMenu.tsx` - Domain actions
- `src/app/api/domains/*/route.ts` - API endpoints

For detailed requirements, see [GitHub Issue #25](https://github.com/Glass-Finch/fl-server-site/issues/25).

### Waveform Visualization

Canvas-based rolling waveform using ReccoBeats for BPM/energy data (Spotify deprecated audio-features in 2024).

**Key Files:**
- `src/lib/reccobeats.ts` - API client with dual caching
- `src/app/components/WaveformVisualizer.tsx` - Canvas renderer
- `src/hooks/useAudioAnalyser.ts` - `useSimulatedAudio()` hook

**Features:** 3-layer sine waves, lerp transitions, copper glow effect, idle breathing animation.

---

## Past Incidents

| Incident | Lesson |
|----------|--------|
| Direct merge to main | NEVER use `git merge` to main. Always use PRs via `gh pr merge` |
| Unauthorized deployments | Always ask before commit/PR/deploy |
| Defending broken code | Switch approaches immediately when asked |
| Weak test assertions | Use specific expected values, not `.not.toBe()` |

---

## Common Tasks (Extended)

**Check Sync Status:**

```bash
curl -s https://fl-server-site.vercel.app/api/sync \
  -X POST \
  -H "Authorization: Bearer $SYNC_SECRET" \
  -H "Content-Type: application/json"
```

**Manual OAuth Flow (if needed):**

1. Generate auth URL (replace CLIENT_ID):

   ```text
   https://accounts.spotify.com/authorize?client_id=CLIENT_ID&response_type=code&redirect_uri=https://httpbin.org/anything&scope=streaming%20user-read-playback-state%20user-modify-playback-state%20user-read-currently-playing%20playlist-read-private
   ```

2. Authorize and copy code from the redirect URL (`?code=...`)

3. Exchange for refresh token:

   ```bash
   curl -X POST https://accounts.spotify.com/api/token \
     -d "grant_type=authorization_code&code=CODE&redirect_uri=https://httpbin.org/anything&client_id=CLIENT_ID&client_secret=CLIENT_SECRET"
   ```

4. Update `SPOTIFY_REFRESH_TOKEN` in Vercel env vars

**Target Project Setup:**

The target Vercel project (separate repo) must implement blocking middleware. See `templates/middleware-blocking.ts`.
