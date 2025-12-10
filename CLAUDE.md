# Domain Roulette - Project Brief & Implementation Plan

## Project Purpose

A system that monitors Frank's Spotify playlist, automatically registers domains based on song titles, and attaches them to an existing Vercel site. This provides a way for Frank to derive predictable domain names from songs he adds, even if other domains are blocked.

## High-Level Behavior

1. Poll Frank's Spotify playlist every 5 minutes (via GitHub Actions)
2. When new tracks appear, generate cheap domain candidates (e.g., first 5 chars + .online/.site)
3. Check availability, budget, and register via NameSilo
4. Attach domain to existing Vercel project (Frank's real site)
5. Store state in Supabase
6. Block "Cat" (abusive user) via iOS version / IP rules in target project

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│  GitHub Actions (every 5 min)                                       │
│  └─> POST /api/sync                                                 │
└──────────────────────────────────────────────────────────────────┬──┘
                                                                   │
┌──────────────────────────────────────────────────────────────────▼──┐
│  fl-server-site (This Next.js App - Control Plane Only)             │
│  ├─ /api/sync         - Polls Spotify, registers domains           │
│  ├─ /api/health       - Health check for cron                       │
│  └─ scripts/          - CLI tools for domain management             │
│                                                                      │
│  NOTE: This app does NOT receive visitor traffic. It only manages   │
│  domain registration and attachment. All visitor traffic goes       │
│  directly to the target Vercel project.                             │
└──────────────────────────────────────────────────────────────────┬──┘
                                                                   │
         ┌─────────────────┬──────────────────┬───────────────────┤
         ▼                 ▼                  ▼                   ▼
┌─────────────┐   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐
│  Spotify    │   │  NameSilo   │   │  Vercel     │   │  Supabase   │
│  Web API    │   │  API        │   │  API        │   │  DB         │
│  (playlist) │   │  (domains)  │   │  (attach)   │   │  (state)    │
└─────────────┘   └─────────────┘   └─────────────┘   └─────────────┘
                                           │
                                           ▼
                              ┌─────────────────────────────────────┐
                              │  Target Vercel Project              │
                              │  (Frank's actual site - separate    │
                              │   repo, receives ALL visitor        │
                              │   traffic on roulette domains)      │
                              │                                     │
                              │  Must implement:                    │
                              │  - UA/IP blocking for Cat           │
                              │  - Domain state lookup (Supabase)   │
                              │  - Disabled/redirect handling       │
                              └─────────────────────────────────────┘
```

## Key Decisions Made

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Registrar | NameSilo | Better API docs, npm package, cheap TLDs ($1-3) |
| Cron trigger | GitHub Actions (5 min) | Free; Vercel Hobby only allows daily crons |
| Architecture | Separate control plane | This app manages domains; target project serves traffic |
| TLDs | Configurable via env var | `TLDS=online,site` |
| Blocking | Template for target project | Traffic goes directly to target, so blocking logic lives there |
| DNS | Vercel nameservers | Register at NameSilo → verify with TXT → change NS to Vercel |

## Project Structure

```
fl-server-site/
├── package.json
├── tsconfig.json
├── next.config.js
├── vercel.json
├── .env.example
├── .github/workflows/sync.yml      # GitHub Actions cron (every 5 min)
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                # Simple landing page
│   │   └── api/
│   │       ├── sync/route.ts       # Main sync endpoint
│   │       └── health/route.ts     # Health check
│   ├── lib/
│   │   ├── spotify.ts              # Spotify Web API client
│   │   ├── namesilo.ts             # NameSilo domain registration + DNS
│   │   ├── vercel.ts               # Vercel domain attachment
│   │   ├── supabase.ts             # Supabase client + queries
│   │   ├── domain-generator.ts     # Song title → domain candidates
│   │   └── budget.ts               # Budget checking logic
│   └── config/
│       └── tlds.ts                 # TLD configuration (from env var)
├── scripts/
│   ├── disable-domain.ts           # CLI: disable a domain
│   ├── redirect-domain.ts          # CLI: set redirect URL
│   ├── enable-domain.ts            # CLI: re-enable a domain
│   └── list-domains.ts             # CLI: list all domains
├── templates/
│   ├── middleware-blocking.ts      # Template for target project
│   └── README.md                   # Instructions for target project
└── supabase/
    └── schema.sql                  # Database schema
```

## Environment Variables

```bash
# Spotify (OAuth - get refresh token once via Authorization Code flow)
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
SPOTIFY_REFRESH_TOKEN=
SPOTIFY_PLAYLIST_ID=           # The playlist to monitor

# NameSilo
NAMESILO_API_KEY=

# Vercel
VERCEL_TOKEN=
TARGET_PROJECT_ID=             # The existing Vercel project to attach domains to
VERCEL_TEAM_ID=                # Optional, if using team

# Supabase
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# Budget limits
MAX_COST_PER_DOMAIN_USD=5      # Skip domains costing more than this
MAX_DAILY_SPEND_USD=20         # Stop registering after this daily spend
MAX_DAILY_DOMAINS=10           # Stop after this many domains per day

# TLD configuration
TLDS=online,site               # Comma-separated list of TLDs to try (in order)

# Security
SYNC_SECRET=                   # Secret token to authenticate cron requests

# Development
DRY_RUN=false                  # Set to "true" to log actions without real API calls
```

## Database Schema (Supabase)

```sql
-- Registered domains
CREATE TABLE domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  tld TEXT NOT NULL,
  cost_usd DECIMAL(10,2) NOT NULL,
  track_id TEXT UNIQUE NOT NULL,          -- UNIQUE for idempotency
  track_name TEXT NOT NULL,
  disabled BOOLEAN DEFAULT FALSE,
  redirect_to TEXT DEFAULT NULL,
  -- Vercel integration status
  vercel_domain_added BOOLEAN DEFAULT FALSE,
  vercel_verified BOOLEAN DEFAULT FALSE,
  vercel_nameservers_set BOOLEAN DEFAULT FALSE,
  verification_txt_host TEXT,
  verification_txt_value TEXT,
  verification_attempts INTEGER DEFAULT 0,  -- Track retry count
  last_error TEXT,                          -- Debug info
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sync state tracking
CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY DEFAULT 1,
  last_sync_at TIMESTAMPTZ,
  last_snapshot_id TEXT,
  CHECK (id = 1)
);

-- Daily spend tracking
CREATE TABLE daily_spend (
  date DATE PRIMARY KEY,
  total_cost_usd DECIMAL(10,2) DEFAULT 0,
  domain_count INTEGER DEFAULT 0
);

CREATE INDEX idx_domains_created_at ON domains(created_at);
CREATE INDEX idx_domains_disabled ON domains(disabled);
```

## Core Workflows

### Sync Job Flow

**Phase A: New Track Processing**

```
1. Verify SYNC_SECRET header
2. Refresh Spotify access token
3. Get current playlist tracks
4. Get all track IDs already in domains table
5. For each NEW track:
   a. Generate domain label (min 3 chars, max 10)
   b. Check budget limits (stop if exceeded)
   c. If DRY_RUN=true: log what would happen, skip
   d. Check availability via NameSilo (batch up to 10)
   e. Register first available non-premium domain
   f. Store in Supabase with vercel_domain_added=false
```

**Phase B: Vercel Integration (runs every sync)**

```
1. For domains where vercel_domain_added=false:
   - Add domain to Vercel, get TXT challenge
   - Add TXT record via NameSilo
   - Set vercel_domain_added=true

2. For domains where vercel_verified=false (up to 10 attempts):
   - Attempt verification
   - If success: set vercel_verified=true

3. For domains where vercel_verified=true but nameservers not set:
   - Change nameservers to ns1/ns2.vercel-dns.com
   - Set vercel_nameservers_set=true
```

### DNS/Nameserver Flow

```
1. Register domain at NameSilo (default NS)
2. Add domain to Vercel → get TXT challenge
3. Add TXT record via NameSilo dnsAddRecord
4. Wait/retry for DNS propagation
5. Verify domain with Vercel
6. Change nameservers to ns1/ns2.vercel-dns.com
7. Mark vercel_nameservers_set=true
```

### Blocking Logic (For Target Project)

```typescript
// Block if:
// 1. UA contains Cat's exact iOS version, OR
// 2. (IP in suspicious list AND UA does NOT contain Frank's iOS version)

interface BlockConfig {
  catIosVersion: string;      // e.g., "iPhone OS 17_4_1"
  frankIosVersion: string;    // Frank's version (never blocked)
  suspiciousIps: string[];    // IPs that may be shared
}
```

## Implementation Order

1. Project scaffold: package.json, tsconfig, next.config, .env.example
2. Supabase setup: schema.sql, supabase client
3. Spotify integration: OAuth token refresh, playlist fetching
4. Domain generation: trackName → candidate domains
5. NameSilo integration: availability, registration, DNS, nameservers
6. Budget logic: daily spend tracking, limit enforcement
7. Vercel integration: domain attachment, verification
8. Sync API route: orchestrate all above
9. CLI scripts: domain management tools
10. GitHub Actions: cron workflow
11. Templates: blocking middleware for target project
12. Documentation: README with setup instructions

## MVP Scope

**Included:**
- Next.js 14 + TypeScript + App Router scaffold
- Spotify token refresh + playlist fetching
- Domain generation (first 5 chars + configurable TLDs)
- NameSilo: availability, registration, TXT record, nameserver change
- Vercel: add domain, verify (with retry across syncs)
- Supabase: domains, sync_state, budget tracking
- CLI scripts: disable, redirect, enable, list
- GitHub Actions cron (5 min)
- DRY_RUN mode
- Error logging

**NOT in MVP:**
- Blocking middleware (template provided, target project implements)
- Domain renewal handling
- Web UI / dashboard
- Notifications

## Day-2 Features

**Near-term:**
- Full blocking middleware template for target project
- Slack/Discord notifications
- Better error tracking

**Longer-term:**
- Web admin dashboard
- Multiple playlist support
- Domain health monitoring
- Renewal logic

## Known Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| DNS propagation delays | Multi-phase sync: retry verification on subsequent syncs |
| NameSilo rate limits | 1 second delay between API calls |
| Track name too short (<3 chars) | Skip and log warning |
| Premium domain slips through | Check `premium` flag AND price before registering |
| Duplicate registration | UNIQUE constraint on track_id |
| NameSilo auto-renew | User must verify auto-renew is OFF in account settings |

## API Reference Links

- [Spotify Web API - Get Playlist](https://developer.spotify.com/documentation/web-api/reference/get-playlist)
- [Spotify Web API - Get Playlist Items](https://developer.spotify.com/documentation/web-api/reference/get-playlists-tracks)
- [NameSilo API Reference](https://www.namesilo.com/api-reference)
- [NameSilo npm package](https://www.npmjs.com/package/namesilo-domain-api)
- [Vercel API - Add Domain to Project](https://vercel.com/docs/rest-api/reference/endpoints/projects/add-a-domain-to-a-project)
- [GitHub Actions Scheduled Workflows](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule)

## CLI Usage

```bash
# Disable a domain (shows 404 to visitors)
npx tsx scripts/disable-domain.ts moret.online

# Redirect a domain
npx tsx scripts/redirect-domain.ts moret.online "https://google.com"

# Re-enable a domain
npx tsx scripts/enable-domain.ts moret.online

# List all domains
npx tsx scripts/list-domains.ts
```

## Setup Instructions

### 1. Deploy Control Plane
```bash
npm install
cp .env.example .env.local
# Fill in environment variables
vercel deploy --prod
```

### 2. Obtain Spotify Refresh Token
1. Create app at [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. Set redirect URI: `http://localhost:3000/callback`
3. Visit: `https://accounts.spotify.com/authorize?client_id=YOUR_CLIENT_ID&response_type=code&redirect_uri=http://localhost:3000/callback&scope=playlist-read-private`
4. Exchange code for tokens (POST to /api/token)
5. Store `refresh_token` in env vars

### 3. Set Up NameSilo
1. Create account, add funds
2. Get API key from [API Manager](https://www.namesilo.com/account/api-manager)

### 4. Set Up Supabase
1. Create project
2. Run `supabase/schema.sql` in SQL editor
3. Get URL and service role key from Settings > API

### 5. Configure GitHub Actions
Add repository secrets:
- `SYNC_URL`: Your Vercel app URL
- `SYNC_SECRET`: Random secret (also in Vercel env vars)

### 6. Set Up Target Project
1. Copy `templates/middleware-blocking.ts` to target project
2. Add Supabase env vars
3. Implement domain state checking in middleware
