# Target Project Setup

This directory contains templates for setting up your **target Vercel project** (the one that serves actual visitor traffic).

## What This Does

The control plane (this repo) registers domains and attaches them to your target Vercel project. But all visitor traffic goes directly to the target project, not here.

The target project needs to:

1. **Block "Cat"** - Check User-Agent and IP against blocking rules
2. **Check domain state** - Look up the domain in Supabase to check if it's disabled or has a redirect
3. **Handle disabled/redirect** - Return 404 or redirect as needed

## Setup Instructions

### 1. Copy the Middleware

Copy `middleware-blocking.ts` to your target project's root as `middleware.ts`:

```bash
cp templates/middleware-blocking.ts /path/to/target-project/middleware.ts
```

### 2. Install Dependencies

Make sure your target project has the Supabase client:

```bash
npm install @supabase/supabase-js
```

### 3. Add Environment Variables

Add these to your target project's Vercel environment variables:

```
SUPABASE_URL=your-supabase-url
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### 4. Configure Blocking Rules

Edit the `BLOCK_CONFIG` object in `middleware.ts`:

```typescript
const BLOCK_CONFIG: BlockConfig = {
  // Cat's iOS version(s) from your logs
  catIosVersions: [
    "iPhone OS 17_4_1",
  ],

  // Frank's iOS version (never blocked)
  frankIosVersion: "iPhone OS 18_0",

  // Suspicious IPs (blocked unless Frank's iOS version)
  suspiciousIps: [
    "192.168.1.100",
  ],
};
```

### 5. Deploy

Deploy your target project to Vercel. The middleware will run on every request.

## How Blocking Works

The middleware blocks requests based on these rules:

1. **iOS Version Match**: If the User-Agent contains Cat's exact iOS version → Block
2. **Suspicious IP + Not Frank**: If IP is in the suspicious list AND User-Agent does NOT contain Frank's iOS version → Block
3. **Otherwise**: Allow the request

This means:
- Cat on her known device: **Blocked** (iOS version match)
- Cat on a new device from a known IP: **Blocked** (suspicious IP, not Frank)
- Frank on any device: **Never blocked** (his iOS version is excluded)
- Cat upgrades iOS but uses a known IP: **Blocked** (suspicious IP, not Frank)
- Cat upgrades iOS and uses a new IP: **Not blocked** (would need to add new iOS version or IP)

## Domain State Checking

The middleware also checks Supabase for the domain's state:

- If `disabled = true` and `redirect_to` is set → Redirect to that URL
- If `disabled = true` and no redirect → Return 404
- If `redirect_to` is set (even if not disabled) → Redirect

You can manage domain state using the CLI scripts in the control plane:

```bash
# Disable a domain (shows 404)
npx tsx scripts/disable-domain.ts happy.online

# Set a redirect
npx tsx scripts/redirect-domain.ts happy.online "https://example.com"

# Re-enable a domain
npx tsx scripts/enable-domain.ts happy.online
```

## Finding User-Agent Strings

To find Cat's or Frank's iOS version from your logs:

1. Check Vercel's request logs or your analytics
2. Look for the iOS version in the User-Agent string
3. Example: `Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X)...`
4. The relevant part is `iPhone OS 17_4_1`

## Troubleshooting

**Middleware not running?**
- Check that `middleware.ts` is in the project root
- Verify the `config.matcher` pattern isn't excluding your paths
- Check Vercel logs for middleware errors

**Blocking wrong users?**
- Double-check the iOS version strings (exact match required)
- Make sure Frank's iOS version is correctly set
- Verify IP addresses are correct (check x-forwarded-for header)

**Domain state not working?**
- Verify Supabase credentials are set in Vercel
- Check that the domain exists in the `domains` table
- Look for errors in Vercel logs
