# Contributing to Audio Queendom

You want to help a playlist buy domains. Excellent. This is a worked, tested example of a system that spends real money safely, so the bar for not breaking it is high and the reward for improving it is reusable everywhere.

## The short version

1. Fork, branch off `main` or a feature branch, keep the change focused.
2. Match the house style: [CODE-STYLE.md](CODE-STYLE.md) for code (read it, this machine spends money), [STYLE-GUIDE.md](STYLE-GUIDE.md) for words, [BRAND-KIT.md](BRAND-KIT.md) for the look.
3. Make sure `.env.local` has every key before you write tests. A skipped test catches nothing.
4. Run `npm run build`, `npm run lint`, `npm run test:ci`.
5. Open a pull request against an issue. Ask before you commit, ask before you open the PR, ask before anyone merges. Nothing goes to `main` except via `gh pr merge`.

## What is especially welcome

- **Token recovery.** The weak point: when Spotify revokes the refresh token, the sync stops until someone re-authorizes by hand. A proper re-authorization flow in the dashboard is the highest-value open work.
- **More tests against real read-only APIs.** They catch provider format changes before they break a sync. Just never let a test touch anything that costs money or mutates state.
- **Reference-quality improvements.** This is a clean example of wiring Spotify, two registrars, DNS and Vercel together with budgets and locks. Anything that makes it a better template helps people far beyond this repo.

## The rules you cannot break

- **Never route around the spending caps or the dry-run switch.** They are the difference between a toy and a liability.
- **Never mock a read-only call or make a real paid call in a test.** Read [CODE-STYLE.md](CODE-STYLE.md); this is the one that bites.
- **Never merge to `main` directly or deploy to production.** It has gone wrong before. Always a PR, always a human yes.

## Issue hygiene

One unit of work, one issue. Update existing issues instead of opening duplicates. Search open and closed first. If it is not in the issue, it is not in the pull request.

## Licence

**MIT.** Your contribution ships under MIT. By opening a pull request you confirm the code is yours to give.
