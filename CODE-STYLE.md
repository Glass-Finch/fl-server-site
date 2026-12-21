# Code Style: how the code is allowed to look

The Glass Finch house conventions are canonical in the [King Maki Lisk hub](https://github.com/makijurowski/KingMakiLisk/blob/main/CODE-STYLE.md). This project's own `CLAUDE.md` has the full, detailed rules and wins where it is more specific. The short version lives here, with the rules that keep this machine from spending your rent.

## This machine spends real money, so

- **Mock everything that costs money or mutates state.** `registerDomain()`, DNS writes, Vercel attaches, Supabase inserts/updates/deletes, Resend emails: all mocked in tests, always. A test that actually registers a domain is a bug that bought a domain.
- **Use real APIs for read-only calls.** Playlist fetches, availability checks, domain listings, Supabase selects: real, because they catch format changes early. A mock here hides the breakage it exists to catch.
- **The budget caps are load-bearing.** `MAX_COST_PER_DOMAIN_USD`, `MAX_DAILY_SPEND_USD`, `MAX_DAILY_DOMAINS` and `DRY_RUN` are not suggestions. Do not route around them. `DRY_RUN=true` is the default for a reason.
- **Locks prevent double runs.** The sync lock exists because two syncs at once spend twice. Respect it.

## Tests

- Specific assertions. `toHaveBeenCalledWith({ id: "sync", locked_by: "lock-123" })`, not `toHaveBeenCalled()`. `toBe(200)`, not `not.toBe(401)`.
- Mock only the function that throws, keep everything else real.
- `test:ci` is safe to run often. `test:integration` uses the Fixie quota, `test:e2e` is Playwright. Know which you are running.
- A test that skips because a credential is missing catches zero bugs. Make sure `.env.local` is complete before writing tests.

## TypeScript

- No `any`, use `unknown`. Interfaces for data shapes, union types for finite options.
- `camelCase` functions as verb plus noun (`fetchLyrics`), `PascalCase` components, `is/has/should` booleans, `SCREAMING_SNAKE` constants.
- Early returns. Handle async carefully: no floating promises, no async functions in void callbacks (`void handleAction(...)`, `onClick={() => void doSomething()}`).

## Git (read the past incidents in CLAUDE.md)

- **Never commit, PR, merge or deploy without being asked.** Each of those is a separate yes.
- **Never merge directly to `main`.** Always a PR via `gh pr merge`. This has gone wrong before; do not repeat it.
- No `vercel --prod`. "Continue" means continue the task, not deploy.

## The look

Follows [BRAND-KIT.md](BRAND-KIT.md): copper on black, system monospace, the three-panel control-plane layout, green for live. Industrial and straight-faced.
