# Audio Queendom

A dashboard that combines a Spotify player with automatic domain registration. When tracks are added to a playlist, domains are automatically registered based on song titles.

## Live Deployment

- **Dashboard**: https://fl-server-site.vercel.app
- **Health Check**: https://fl-server-site.vercel.app/api/health

## Features

### Dashboard

- **Spotify Player** - Custom Web Playback SDK player with playlist display
- **Synced Lyrics** - Karaoke-style lyrics from LRCLIB, synced to playback position
- **Rolling Waveform** - Canvas-based multi-layer sine wave visualization synced to BPM via ReccoBeats API
- **Domain Registry** - Live view of registered domains and sync logs

### Automatic Domain Registration

Monitors a Spotify playlist and registers `.online` domains for new tracks:

1. GitHub Actions triggers sync every 5 minutes
2. Checks the most recent track in playlist
3. If new → generates domain (first 5 chars + `.online`)
4. Registers via NameSilo API
5. Attaches to Vercel project
6. Sets DNS A record to Vercel (76.76.21.21)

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

GitHub Actions (5 min cron)
         │
         ▼
    /api/sync ──► Spotify API (get playlist)
              ──► NameSilo API (register domain)
              ──► Vercel API (attach domain)
              ──► Supabase (store state)
```

## Development

```bash
npm install
npm run dev           # Local development
npm run build         # Production build
npm run test:ci       # Run tests with coverage
```

## CLI Scripts

```bash
npm run list-domains              # List all domains
npm run disable-domain <domain>   # Block a domain (404)
npm run enable-domain <domain>    # Re-enable a domain
npm run redirect-domain <d> <url> # Set redirect
```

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
- **Vercel** - Hosting + domain attachment
- **ReccoBeats** - Audio features API for BPM (free, no key required)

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
3. Get refresh token via OAuth flow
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
| Spotify token expired | Re-authorize via OAuth flow |
| NameSilo rate limited | Code includes delays, wait and retry |

## License

Private - Internal use only
