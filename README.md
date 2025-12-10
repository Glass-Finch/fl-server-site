# Domain Roulette Control Plane

A system that monitors a Spotify playlist for new tracks, automatically registers domains based on song titles, and attaches them to an existing Vercel project.

## Live Deployment

- **Control Plane**: https://fl-server-site.vercel.app
- **Health Check**: https://fl-server-site.vercel.app/api/health
- **GitHub Actions**: Runs sync every 5 minutes

## How It Works

1. **GitHub Actions** triggers a sync every 5 minutes
2. **Spotify API** is polled for new tracks in the playlist
3. For each new track, a **domain is generated** (first 5 chars + TLD)
4. **NameSilo API** checks availability and registers the domain
5. **Vercel API** attaches the domain to the target project
6. Domain state is stored in **Supabase**

## Architecture

```
GitHub Actions (cron) → /api/sync → Spotify API
                                  → NameSilo API (register domain)
                                  → Vercel API (attach domain)
                                  → Supabase (store state)

Visitor traffic → Target Vercel Project (separate repo)
```

**Important**: This control plane does NOT serve visitor traffic. It only manages domain registration. The target project (a separate Vercel deployment) receives all visitor traffic.

## CLI Scripts

```bash
# List all domains
npm run list-domains

# Disable a domain (shows 404 to visitors)
npm run disable-domain happy.online

# Set a redirect
npm run redirect-domain happy.online "https://example.com"

# Re-enable a domain
npm run enable-domain happy.online
```

## Configuration

### Budget Limits

```bash
MAX_COST_PER_DOMAIN_USD=5   # Skip domains over this price
MAX_DAILY_SPEND_USD=20      # Stop after this daily spend
MAX_DAILY_DOMAINS=10        # Stop after this many domains/day
```

### TLDs

```bash
TLDS=online,site            # Comma-separated, tried in order
```

### Dry Run Mode

```bash
DRY_RUN=true                # Log actions without making real API calls
```

## Development

```bash
# Install dependencies
npm install

# Run locally
npm run dev

# Test sync (requires .env.local)
curl -X POST http://localhost:3000/api/sync \
  -H "Authorization: Bearer YOUR_SYNC_SECRET"
```

## Setup (For New Deployments)

### 1. Clone and Install

```bash
git clone <this-repo>
cd fl-server-site
npm install
cp .env.example .env.local
```

### 2. Set Up Supabase

1. Create a project at [supabase.com](https://supabase.com)
2. Go to SQL Editor and run `supabase/schema.sql`
3. Get your URL and service role key from Settings → API
4. Add to `.env.local`

### 3. Set Up Spotify

1. Create an app at [developer.spotify.com](https://developer.spotify.com/dashboard)
2. Set redirect URI to `https://httpbin.org/anything`
3. Get a refresh token via OAuth Authorization Code flow
4. Add credentials to `.env.local`

### 4. Set Up NameSilo

1. Create account at [namesilo.com](https://www.namesilo.com)
2. **Add funds** to your account (for domain registration)
3. Get API key from [API Manager](https://www.namesilo.com/account/api-manager)
4. **IMPORTANT**: Verify auto-renew is OFF in account settings

### 5. Set Up Vercel

1. Get a token from [vercel.com/account/tokens](https://vercel.com/account/tokens)
2. Get your target project ID (from project settings)
3. Add to `.env.local`

### 6. Deploy to Vercel

```bash
vercel deploy --prod
```

Then add all environment variables via Vercel dashboard or CLI.

### 7. Configure GitHub Actions

Add these secrets to your GitHub repo (Settings → Secrets → Actions):

- `SYNC_URL`: Your deployed Vercel URL
- `SYNC_SECRET`: A random string (also add to Vercel env vars)

### 8. Set Up Target Project

Copy `templates/middleware-blocking.ts` to your target project. See `templates/README.md` for details.

## Troubleshooting

### Domain not verifying?

DNS propagation can take 1-60 minutes. The sync will retry verification on subsequent runs.

### Budget exceeded?

Check daily spend with `npm run list-domains`

### Spotify token expired?

Refresh tokens are long-lived but can be revoked. Re-authorize if needed.

### Rate limited?

NameSilo has a 1 req/sec limit. The code includes delays, but you may see errors if registering many domains quickly.

## License

Private - Internal use only
