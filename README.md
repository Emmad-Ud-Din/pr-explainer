# PR Explainer

An AI reviewer for GitHub pull requests. When a pull request is opened or updated, PR Explainer
reads the diff and posts one comment that explains the change in plain English, lists likely bugs
and security issues by severity, and suggests questions a reviewer should ask the author.

It runs as a GitHub App on Next.js, reviews with the Claude API using structured outputs, runs
each review as a retryable background job, and saves every review and its cost to PostgreSQL for
a private dashboard. An LLM-judged eval measures review quality and was used to improve the prompt.

![A PR Explainer review comment on a pull request that was split into two parts](docs/review-comment.png)

## Results

Review quality is measured with an eval of 23 diffs: 16 with one planted bug each (such as SQL
injection, prompt injection, a missing `await`, an off-by-one, XSS and path traversal) and 7 clean
diffs that should not raise alarms. Each case runs twice through the app's real review code, and
the reviews are graded by code checks and a Claude Haiku judge.

| Metric | Baseline prompt | Improved prompt |
|---|---|---|
| Planted bugs found | 32/32 (100%) | 32/32 (100%) |
| No false alarm on clean diffs | 14/14 (100%) | 14/14 (100%) |
| Summary accurate (judge) | 45/46 (98%) | 46/46 (100%) |
| Summary is 2–4 sentences | 34/46 (74%) | **46/46 (100%)** |
| Cost for 46 reviews | $0.70 | $0.73 |

The baseline showed that a quarter of the summaries were a single sentence, because the length
rule was only in the schema's description. Adding summary instructions to the system prompt fixed
that without changing bug finding or false alarms. All 16 planted bugs were found in both runs, so
harder cases are needed to tell future versions apart on bug finding.

## How it works

```mermaid
flowchart LR
    GH[GitHub: PR opened or updated] -->|webhook| WH["/api/github/webhook<br/>verify HMAC signature"]
    WH -->|send event, reply 202| ING[Inngest job]
    ING --> S1[get head commit]
    S1 --> S2[find existing review comment]
    S2 --> S3[download diff]
    S3 --> S4["review each part<br/>with Claude, in parallel"]
    S4 --> S5[post or update comment]
    S5 --> S6[(save review and cost<br/>to PostgreSQL)]
    S6 --> DB["/dashboard<br/>(password protected)"]
```

1. GitHub sends a webhook when a pull request is opened, reopened or gets new commits.
2. The webhook route checks the HMAC-SHA256 signature, sends an event to Inngest and replies
   `202` straight away, because GitHub expects an answer within about 10 seconds.
3. The Inngest job runs in steps. Each step's result is saved, so a failed step is retried
   without redoing the steps before it.
4. Lockfiles, generated files and binaries are removed. Large diffs are split into up to 3 parts,
   each told which part it is, and reviewed in parallel; the parts are then merged into one review.
5. The review is posted as one comment, which is updated on later commits instead of adding a new
   comment each time. A commit that has already been reviewed is skipped.
6. The review's risk counts and cost are saved, and shown on the dashboard.

The paste-a-diff page (`/review`) and the GitHub App share the same review code, so both give the
same reviews.

## Design decisions

- **Structured output instead of free text.** Claude answers in a schema defined once with Zod
  (summary, risks with file, line and severity, questions), so the app can rely on the shape of
  every review. Unknown files or lines are `null` rather than invented.
- **Background jobs with steps.** A review can take longer than a webhook may wait, so it runs as
  an Inngest job. Claude calls that fail are retried; work that already succeeded is not repeated.
- **One comment per pull request.** A hidden marker in the comment records the reviewed commit, so
  new commits update the same comment and an already-reviewed commit is not paid for twice.
- **Signature verification before anything else.** The webhook URL is public, so every request is
  checked with a constant-time comparison before its contents are trusted.
- **Prompt injection defence.** Anyone who opens a pull request writes text the model reads. The
  diff is treated as untrusted data, and attempts to instruct the reviewer are reported as a
  high-severity risk. The app can only comment, so it cannot approve or merge anything.
- **Cost control.** Generated files are skipped, oversized diffs are refused before calling the
  model, and each review's token cost is recorded. The public `/review` page is rate limited to
  5 reviews per hour per visitor and 50 per day in total, and is blocked if the rate limiter is
  unavailable rather than left unlimited.
- **Least privilege.** The GitHub App only has read and write access to pull requests, and is
  installed only on chosen repositories.
- **Measure before changing the prompt.** Prompt changes are compared with an eval run against a
  saved baseline, so an improvement in one metric is checked against the others.

## Tech stack

- **Next.js 16** (App Router) + **TypeScript** + **Tailwind CSS**
- **Claude API** (`@anthropic-ai/sdk`) with structured outputs validated by **Zod**
- **GitHub App** + **Octokit** for webhooks, authentication, diffs and comments
- **Inngest** for background jobs with retryable steps
- **PostgreSQL** on **Neon**, with **Drizzle ORM** and migrations
- **Upstash Redis** for rate limiting
- **Vitest** for tests, **GitHub Actions** for CI and the eval, **Vercel** for hosting

## Getting started

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run db:migrate           # creates the reviews table
npm run dev
```

Then open http://localhost:3000 and go to **Try it out** (`/review`). To run the GitHub review
job locally, add `INNGEST_DEV=1` to `.env.local` and start the Inngest dev server in another
terminal with `npx inngest-cli@latest dev`.

### Environment variables

| Variable | Used for |
|---|---|
| `ANTHROPIC_API_KEY` | Calling Claude (needed for any review) |
| `GITHUB_APP_ID` | Logging in as the GitHub App |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | The app's private key (`.pem`) encoded as one Base64 line |
| `GITHUB_WEBHOOK_SECRET` | Verifying webhook signatures; must match the GitHub App settings |
| `DATABASE_URL` | PostgreSQL connection for saving reviews (added by the Vercel Neon integration) |
| `DASHBOARD_PASSWORD` | Password for `/dashboard`; also signs the login cookie |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis for rate limiting `/review` (added by the Vercel Upstash integration) |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Inngest in production (added by the Vercel Inngest integration) |

To turn the private key into one line in PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("your-app.private-key.pem"))
```

### Setting up the GitHub App

1. GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App**.
2. Webhook URL: `https://<your-domain>/api/github/webhook`, with a long random webhook secret.
3. Repository permissions: **Pull requests: Read and write**. Subscribe to **Pull request** events.
4. Generate a private key (Credentials → Key pairs) and install the app on the repositories to review.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript type check |
| `npm test` | Run the tests once |
| `npm run test:watch` | Run the tests in watch mode |
| `npm run db:generate` | Create a migration after changing the database schema |
| `npm run db:migrate` | Apply migrations to the database |
| `npm run eval` | Run the review-quality eval locally (calls the Claude API and costs money) |

## Testing

140 automated tests run in CI on every push and pull request, together with lint, type check and
build. Claude, GitHub, Inngest, the database and Redis are replaced with fakes, so the tests are
fast, free and need no network. They cover webhook signature checks, file filtering and diff
splitting, chunking and merging, the comment format, the background job's steps and retries,
saving reviews, the dashboard numbers and login, and rate limiting.

## Eval

The eval lives in `evals/pr-review/`: `cases.json` holds the 23 cases and `run-eval.mjs` runs them.

- Run it from GitHub: **Actions → Eval → Run workflow**. It needs the `ANTHROPIC_API_KEY`
  repository secret and only runs when started by hand, because each run costs money (about $0.70
  for all 23 cases twice). Results are saved as a downloadable artifact.
- Each run is saved under a variant name (`baseline`, `v1`, ...) so changes can be compared.
- The runner records a fingerprint of itself, the cases and the review code, and refuses to run
  after any of them change until the change is approved, so results always come from code that
  was checked.

## Project structure

```
src/
  app/
    page.tsx                    Home page
    review/                     Paste-a-diff page (form and result)
    dashboard/                  Review history, costs and risk counts; login page
    api/review/                 POST endpoint used by the paste-a-diff page (rate limited)
    api/github/webhook/         GitHub webhook: verify, send an Inngest event, reply 202
    api/inngest/                Endpoint Inngest calls to run jobs
  inngest/
    review-pull-request.ts      The review job and its steps
  lib/
    diff-filter.ts              Which files are worth reviewing
    rate-limit.ts               Per-visitor and daily limits for /review
    review/                     Review logic: Claude call, schema, chunking, merging, format, cost
    github/                     GitHub App login, diffs, comments; webhook signature check
    db/                         Drizzle schema, connection and saving reviews
    dashboard/                  Dashboard numbers and login cookie
drizzle/                        Database migrations
evals/pr-review/                Eval cases and runner
.github/workflows/              CI and the manual eval workflow
```

## Roadmap

- Harder eval cases: bugs hidden in larger diffs and diffs with more than one bug
- Comments on the exact line of code, as well as the summary comment
- Merge near-duplicate questions when a large diff is split into parts
