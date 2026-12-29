<p align="center">
  <img src="docs/frank-portrait.png" alt="Frank, at sunset" width="440">
</p>

<h1 align="center">Audio Queendom</h1>

<p align="center"><strong>Every song we add buys a piece of the internet.</strong></p>

<p align="center"><a href="https://fl-server-site.vercel.app"><strong>Live: fl-server-site.vercel.app</strong></a></p>

This and <a href="https://franklisk.com/?device=frank">franklisk.com</a> are two sides of the same love letter: one is the portrait, this one is the music that buys him an address every time we add a song.

Audio Queendom watches one Spotify playlist. When a new track lands, it registers a domain named after the song, points it at a live site, and shows the whole thing happening on a dashboard with a player and a waveform. A playlist is a diary; this one leaves a permanent address for every entry.

Under the joke is careful engineering: spending caps, a dry-run switch, locks against double runs, and a log of every step.

## What it was built for

Audio Queendom is a dead drop. It lets someone put up a fresh copy of a website from something as innocuous as a playlist.

A person living under surveillance cannot safely bookmark a help site, and a site that sits at one address can be found, blocked or watched. So the address moves. Someone on the outside adds a song to a playlist. The machine registers a new domain named after that song and points it at the live site. The person on the inside already knows the rule, so they can guess the address from the track name. They get constant updates without anyone sending them a link, and what lands in their browser history looks like a song title. To anyone reading over their shoulder it is a music playlist.

It was made as a tool to fight domestic violence, coercive control and gang stalking.

## Who This Is For

- **The person being watched.** Someone whose phone, browser history or messages are checked by somebody else, who needs a way back to a site that keeps moving and never looks like what it is.
- **The person on the outside.** Someone who wants to keep a door open for them by doing nothing more suspicious than adding a song.
- **The listener.** Someone who wants to see what is playing right now, with a live waveform, on a page that changes with the music.
- **The playlist keeper.** Someone who adds a song and wants the world to change a little because of it: a new domain appears, named after the track.
- **The builder.** Someone who wants a worked, tested example of a system that spends real money safely, with budget limits, a dry-run switch and a full log.

## Why Contribute

- **It is a clean reference** for wiring Spotify, two domain registrars, DNS and Vercel together with spending caps and locks. Improvements here are reusable anywhere.
- **Token recovery** used to be the weak point: when Spotify revokes the refresh token the sync stops. There is now a [reconnect page](https://fl-server-site.vercel.app/reconnect) for the playlist owner. Making it one tap, with no copy and paste, is open work.
- **Tests against real read-only APIs** catch format changes early. More of them are welcome.

## The Larger Idea

A playlist is a diary. This turns one into infrastructure: every song leaves a permanent address on the internet. It is a small proof that personal software can be playful and still be engineered with care, with budgets, audit logs and a way to switch it off.

## House docs

[CONTRIBUTING.md](CONTRIBUTING.md) for how to help, [CODE-STYLE.md](CODE-STYLE.md) for conventions and the rules that keep this thing from spending your rent, [BRAND-KIT.md](BRAND-KIT.md) for the copper-on-black look, and [STYLE-GUIDE.md](STYLE-GUIDE.md) for the voice.

## Live Deployment

- **Dashboard**: https://fl-server-site.vercel.app
- **Health Check**: https://fl-server-site.vercel.app/api/health

## Features

### Dashboard

- **Spotify Player** - Custom Web Playback SDK player with playlist display
- **Synced Lyrics** - Karaoke-style lyrics from LRCLIB, synced to playback position
- **Rolling Waveform** - Canvas-based multi-layer sine wave visualization synced to BPM via ReccoBeats API
- **Domain Registry** - Live view of registered domains and sync logs
- **Manual Domain Management** - CLI-style command panel for domain operations

### Email Notifications

Get notified via email (Resend) when:
- A domain is successfully deployed
- NameSilo balance drops below threshold (default: $5)
- NameSilo balance is critically low (< $1)

### Automatic Domain Registration

Monitors a Spotify playlist and registers `.online` domains for new tracks:

1. GitHub Actions triggers sync every 15 minutes
2. Checks the most recent track in playlist
3. If new → generates domain (first 5 chars + `.online`)
4. Registers via NameSilo API
5. Attaches to Vercel project
6. Sets DNS A record to Vercel IP

**Example**: "Fatha Fig Ya" → `fatha.online`

**Note**: Only the most recent track is processed per sync. Older unprocessed tracks are never backfilled.

## Architecture

```text
┌─────────────────────────────────────────────────────────────┐
│                        Dashboard                             │
├───────────────┬─────────────────┬───────────────────────────┤
│ Spotify       │   Waveform      │   Domain Registry         │
│ Player        │   Visualizer    │   + Sync Logs             │
│ + Lyrics      │                 │                           │
└───────────────┴─────────────────┴───────────────────────────┘

GitHub Actions (15 min cron)
         │
         ▼
    /api/sync ──► Spotify API (get playlist)
              ──► NameSilo/Namecheap (domain registration & DNS)
              ──► Vercel API (attach domain)
              ──► Supabase (store state)
```

## Development

```bash
npm install
npm run dev           # Local development
npm run build         # Production build
npm run test:ci       # Run unit tests with coverage
npm run test:e2e      # Run E2E tests (Playwright)
npm run lint          # Run ESLint
npm run format        # Format code with Prettier
npm run format:check  # Check formatting (CI)
```

## Code Quality

### Pre-commit Hooks

This project uses Husky to run the full check chain before each commit:

```bash
# Runs automatically on commit, in order:
npm run lint && npm run format:check && npm run test:ci && npm run test:integration && npm run test:e2e
```

A commit is blocked if any step fails. `test:integration` uses the Fixie quota and `test:e2e` runs Playwright, so both need a complete `.env.local`. Use `git commit --no-verify` to bypass (emergencies only, and only after running the checks that your environment can run).

### E2E Tests

E2E tests use Playwright to verify the dashboard loads correctly. They run automatically in CI with credentials from GitHub secrets.

To run locally, ensure `.env.local` has all required credentials (see `.env.example`).

### ESLint Rules

Key rules enforced:
- **No floating promises** - All async calls must be awaited or explicitly voided
- **No misused promises** - Async functions can't be passed to void-returning callbacks
- **Max 150 lines per function** - Keep functions focused (warning)
- **Max complexity of 20** - Reduce cyclomatic complexity (warning)

## CLI Scripts

```bash
npm run list-domains              # List all domains
npm run disable-domain <domain>   # Block a domain (404)
npm run enable-domain <domain>    # Re-enable a domain
npm run redirect-domain <d> <url> # Set redirect
```

## Manual Domain Management

The dashboard includes a CLI-style command panel for managing domains without using external tools.

### Dashboard Commands

| Command | Description |
|---------|-------------|
| `/check <domain>` | Check availability and price |
| `/add <domain> [registrar]` | Add existing domain (namesilo or namecheap) |
| `/refresh <domain>` | Force DNS/verification status refresh |
| `/help` | Show available commands |

### Domain Actions Menu

Click the ⋮ menu on any domain row for:
- **Disable/Enable** - Block or restore domain access
- **Set Redirect** - Redirect to another URL
- **View DNS** - See DNS configuration details
- **Refresh Status** - Force status refresh
- **Remove** - Remove from system (keeps domain at registrar)

### Management API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/domains/check` | POST | Check domain availability |
| `/api/domains/purchase` | POST | Purchase and deploy domain |
| `/api/domains/add-existing` | POST | Add owned domain to system |
| `/api/domains/[domain]/disable` | POST | Disable/enable domain |
| `/api/domains/[domain]/redirect` | POST | Set/clear redirect |
| `/api/domains/[domain]/dns` | GET | Get DNS details |
| `/api/domains/[domain]/refresh` | POST | Refresh domain status |
| `/api/domains/[domain]/remove` | DELETE | Remove from system |

All endpoints above require `Authorization: Bearer <SYNC_SECRET>` header.

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/spotify-reconnect` | POST | Body `{ "pasted": "<code, redirect address, or the whole page>" }`. Trades a fresh Spotify authorization code for tokens and saves them. No bearer token; refuses an account Spotify shows is not the playlist's owner, and saves with a `warning` if the playlist cannot be read. Returns 400 (no code found), 403 (wrong account), 502 (Spotify refused the code). |

### API Error Responses

| Status | Meaning |
|--------|---------|
| 400 | Invalid request (missing params, bad format) |
| 401 | Unauthorized (missing or invalid auth header) |
| 404 | Resource not found |
| 409 | Conflict (domain already managed) |
| 429 | Rate limited (check `Retry-After` header) |
| 500 | Internal server error |
| 502 | Upstream API failure |
| 503 | Service unavailable (sync in progress) |

## Configuration

### Environment Variables

| Variable | Purpose |
|----------|---------|
| `DRY_RUN` | `true` to skip real registration |
| `MAX_COST_PER_DOMAIN_USD` | Max price per domain (default: $5) |
| `MAX_DAILY_SPEND_USD` | Daily budget limit (default: $20) |
| `MAX_DAILY_DOMAINS` | Max domains per day (default: 10) |
| `TLDS` | TLD to use (default: `online`) |

### Required Services

- **Spotify** - App credentials + refresh token with streaming scopes
- **Supabase** - Database for domains, sync state, logs
- **NameSilo** - Domain registration (requires account balance)
- **Namecheap** - DNS management (requires Fixie proxy for IP whitelisting)
- **Vercel** - Hosting + domain attachment
- **ReccoBeats** - Audio features API for BPM/energy (free, no key required). Falls back to `{ tempo: 120, energy: 0.5 }` on error. Used because Spotify deprecated their audio-features API in 2024.
- **Resend** - Email notifications (optional, for deployment alerts and low funds warnings)

### If the playlist sync stops

`/api/sync` fails with `Failed to refresh Spotify token: 400 invalid_grant` when Spotify has revoked the stored
refresh token (a password change, removed app access, or a long idle period will do it). The dashboard still loads,
but no new tracks are read and no domains are registered. **Which playlists work.** Since Spotify's February 2026 Web API change, a development-mode app is only given the songs of a playlist that the connected account owns or collaborates on. A public playlist owned by someone else comes back as a name with no songs, or as not found. Connect with the account that owns the playlist, or have the owner add the connected account as a collaborator. The reader accepts both the old (`tracks`/`track`) and new (`items`/`item`) response shapes.

The fix is the **Reconnect Spotify** button at the top of the dashboard. It opens `/reconnect`: approve the app on
Spotify, copy the top of the page Spotify sends you to (down past the long code is enough), paste it, save. The server trades the code for tokens with its own
credentials and stores them in the `spotify_tokens` table, which the app reads before any environment variable. An account
Spotify shows is not the playlist's owner is refused. If Spotify will not show the playlist at all, the connection is
saved with a warning. The page needs no secret typed in.

## Setup

### 1. Clone and Install

```bash
git clone <repo>
npm install
cp .env.example .env.local
```

### 2. Supabase

1. Create project at [supabase.com](https://supabase.com)
2. Run `supabase/schema.sql` in SQL Editor
3. Get URL and service role key from Settings → API

### 3. Spotify

1. Create app at [developer.spotify.com](https://developer.spotify.com/dashboard)
2. Add redirect URI: `https://httpbin.org/anything`
3. Get the first refresh token by opening `/reconnect` on the deployed site (or the terminal flow in `CLAUDE.md`)
4. Required scopes: `streaming`, `user-read-playback-state`, `user-modify-playback-state`, `playlist-read-private`

### 4. NameSilo

1. Create account at [namesilo.com](https://www.namesilo.com)
2. Add funds for domain registration
3. Get API key from [API Manager](https://www.namesilo.com/account/api-manager)
4. Disable auto-renew in account settings

### 5. Vercel

1. Get token from [vercel.com/account/tokens](https://vercel.com/account/tokens)
2. Get target project ID from project settings
3. Deploy: `vercel deploy --prod`

### 6. GitHub Actions

Add secrets to repo (Settings → Secrets → Actions):
- `SYNC_URL` - Deployed Vercel URL
- `SYNC_SECRET` - Random string (also in Vercel env)

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Domain not verifying | DNS propagation takes 1-60 min, sync retries automatically |
| Budget exceeded | Check with `npm run list-domains` |
| Spotify token issues | Tokens auto-rotate via Supabase `spotify_tokens` table. If the token is revoked, use **Reconnect Spotify** at the top of the dashboard (`/reconnect`). `CLAUDE.md` has the terminal fallback. |
| Registrar rate limited | Both NameSilo and Namecheap have rate limits. Code includes delays, wait and retry |

## License

Private - Internal use only

## Who makes this

We are **Maki Lisk** (King Maki Lisk), a software and data engineer who came up through Apprenti at Microsoft and went on to Northwestern Mutual. We are also an author, an artist, a mother of eight, and a write-in candidate for president. We design and direct everything in this repository.

Glass Finch Development Studios and Cerebral Magic are ours too. Who we are, and how everything we build fits together, is told once, on [the King Maki Lisk README](https://github.com/makijurowski/KingMakiLisk#the-family).

<!-- The same footer closes every README we have. -->
---

**Use it.** Tap a picture to see it full size, or a name to open the site.

<table>
  <tr>
    <td align="center"><a href="https://maki-lisk.vercel.app/img/sites/starwoven.webp"><img src="https://maki-lisk.vercel.app/img/sites/starwoven.webp" alt="Starwoven, a picture of the site" width="220"></a><br><a href="https://starwoven.app"><strong>Starwoven</strong></a></td>
    <td align="center"><a href="https://maki-lisk.vercel.app/img/sites/deception-pass.webp"><img src="https://maki-lisk.vercel.app/img/sites/deception-pass.webp" alt="Deception Pass, a picture of the site" width="220"></a><br><a href="https://deception-pass.vercel.app"><strong>Deception Pass</strong></a></td>
    <td align="center"><a href="https://maki-lisk.vercel.app/img/sites/transtrackr.webp"><img src="https://maki-lisk.vercel.app/img/sites/transtrackr.webp" alt="TransTrackr, a picture of the site" width="220"></a><br><a href="https://transtrackr.vercel.app"><strong>TransTrackr</strong></a></td>
  </tr>
  <tr>
    <td align="center"><a href="https://maki-lisk.vercel.app/img/sites/transcribe-me.webp"><img src="https://maki-lisk.vercel.app/img/sites/transcribe-me.webp" alt="TranscribeMe, a picture of the site" width="220"></a><br><a href="https://transcribe-me-site.vercel.app"><strong>TranscribeMe</strong></a></td>
    <td align="center"><a href="https://maki-lisk.vercel.app/img/sites/audio-queendom.webp"><img src="https://maki-lisk.vercel.app/img/sites/audio-queendom.webp" alt="Audio Queendom, a picture of the site" width="220"></a><br><a href="https://fl-server-site.vercel.app"><strong>Audio Queendom</strong></a></td>
    <td align="center"><a href="https://maki-lisk.vercel.app/img/sites/trials-of-the-fairies.webp"><img src="https://maki-lisk.vercel.app/img/sites/trials-of-the-fairies.webp" alt="Trials of the Fairies, a picture of the site" width="220"></a><br><a href="https://yugioh.shubadub.com"><strong>Trials of the Fairies</strong></a></td>
  </tr>
</table>

**Read it:** [King Maki Lisk](https://maki-lisk.vercel.app) | [The Book of Maki](https://maki-lisk.vercel.app/#read) | [Short stories](https://maki-lisk.vercel.app/stories/) | [The Mother on Paper](https://maki-lisk.vercel.app/receipts/the-mother-on-paper.html) | [The Giving Ledger](https://maki-lisk.vercel.app/giving/) | [Letters from a Ghost](https://lettersfromaghost.com)

**Watch it:** [Hotel Deadland](https://maki-lisk.vercel.app/hotel-deadland/) | [YouTube](https://www.youtube.com/@MakiLisk77) | [TikTok](https://www.tiktok.com/@makijane0)

**Find us:** [LinkedIn](https://www.linkedin.com/in/makijurowski) | [Instagram](https://www.instagram.com/makimotherfuckinglisk) | [Reddit](https://www.reddit.com/user/Qthulu) | [makijurowski](https://github.com/makijurowski) | [Glass Finch](https://github.com/Glass-Finch)
