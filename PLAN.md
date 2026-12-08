# Build Plan

An AI reviewer for GitHub pull requests: it explains what changed, flags likely bugs and
suggests questions for reviewers.

**Status:** Phases 0–2 are complete. PR Explainer reviews pull requests automatically and
posts the review as a comment. Phase 3 (reliability) is next.

## Stack

| Part | Choice | Status |
|---|---|---|
| Frontend + backend | Next.js (TypeScript) + Tailwind | ✅ In use |
| AI | Claude API (`@anthropic-ai/sdk`) with structured outputs validated by Zod | ✅ In use |
| GitHub connection | GitHub App + Octokit | ✅ In use |
| Tests and CI | Vitest + GitHub Actions (lint, type check, tests, build) | ✅ In use |
| Hosting | Vercel | ✅ In use |
| Background work | Next.js `after()` | ✅ In use; to be replaced by Inngest in Phase 3 |
| Database | Postgres + Drizzle ORM | Planned (Phase 4) |

## Phase 0: Setup ✅

- [x] Next.js + TypeScript + Tailwind
- [x] Vitest with a first unit test
- [x] GitHub Actions CI: lint, type check, test, build
- [x] Deploy to Vercel

## Phase 1: The AI core ✅

- [x] `/review` page: paste a diff and see the review
- [x] `POST /api/review` validates its input and sends the diff to Claude
- [x] Structured output with a Zod schema: summary, risks (file, line, severity, title,
      explanation) and questions for the author
- [x] System prompt: focus on bugs, security issues and edge cases; no style nitpicks; never
      invent problems
- [x] Error handling on the server (502) and in the page (`try/catch/finally`)
- [x] Size limit (100,000 characters, 413) to control cost
- [x] Skip lockfiles, generated files and binaries before sending (422 if nothing is left)
- [x] Risks without a file name use `null` instead of a made-up placeholder
- [x] Tests for the route (Claude mocked), diff splitting and file filtering
- [x] Windows line endings handled (found by a test)

## Phase 2: GitHub integration ✅

- [x] Shared `reviewDiff` function used by both the website and the webhook
- [x] GitHub App with least-privilege permissions (pull requests: read and write)
- [x] `POST /api/github/webhook` with HMAC-SHA256 **signature verification**
      (constant-time comparison)
- [x] Reviews pull requests that are opened, reopened or updated (`synchronize`)
- [x] Logs in as the app (JWT → installation token) and fetches the diff
- [x] Formats the review as Markdown and posts it as a pull request comment
- [x] Replies to GitHub immediately (202) and reviews in the background with `after()`
- [x] Posts an explanation when a review can't be done (too large, only lockfiles, AI unavailable)
- [x] Prompt injection defence: the diff is untrusted data, and attempts to instruct the
      reviewer are reported as a high-severity risk
- [x] Tests for signatures, the comment format and the webhook route (59 tests in total)
- [x] Real-world testing: clean code, SQL injection, prompt injection, lockfile-only and
      oversized pull requests
- [x] Error messages that read well on both the website and GitHub

**Changed from the original plan:** no "Sign in with GitHub" yet (the app is installed from
GitHub's own settings), and no database yet (moved to Phase 4). The private key is stored as a
single Base64 line, because multi-line keys don't fit well in environment variables.

## Phase 3: Reliability (next)

- [ ] **One review per commit, one comment per PR:** a hidden marker in each comment records
      the reviewed commit. Skip commits that were already reviewed, and update the existing
      comment instead of adding a new one on every push.
- [ ] **Track cost:** log tokens used and the cost of every review
- [ ] **Background jobs with retries:** replace `after()` with Inngest, so failed reviews retry
      and survive redeploys
- [ ] *(Optional)* Review very large pull requests in chunks instead of refusing them

**Done when:** pushing several commits to a PR leaves one up-to-date review comment, a
redelivered webhook never costs a second review, and a failed review retries on its own.

## Phase 4: Dashboard

- [ ] Database (Postgres + Drizzle) for installations, repos and reviews
- [ ] Review history per repo
- [ ] Per-repo settings: ignored paths, strictness, on/off
- [ ] Cost totals per repo and per month

## Phase 5: Evaluation

- [ ] 20–30 small pull requests with planted bugs, plus clean ones
- [ ] Script that runs the reviewer on all of them and measures:
  - **catch rate:** planted bugs found
  - **false positives:** problems reported in clean code
- [ ] Compare models and effort settings on quality and cost
- [ ] Run it on every prompt change; keep a results table in the README

## Phase 6: Polish and launch

- [ ] README with demo GIF, architecture diagram, eval results and design decisions
- [ ] Install on friends' or classmates' repos
- [ ] Rate limiting on the public `/review` page
- [ ] Write CV bullets

## Optional extras

- Comments on the exact line of code instead of one big comment
- "Explain for a newcomer" mode
- Re-review only what changed since the last review

## Things to keep in mind

- **Cost:** keep a monthly spending limit in the Anthropic Console. The `/review` page is
  public, and every push to an open PR currently triggers a new review.
- **Secrets:** API keys, the webhook secret and the GitHub App private key live only in
  environment variables (`.env.local` and Vercel), never in code, commits or chat.
- **Deployments:** when something works in tests but fails live, check the environment first:
  are the variables set for Production, and has the new deployment finished?
