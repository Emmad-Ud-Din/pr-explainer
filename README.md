# PR Explainer

An AI reviewer for GitHub pull requests. When a pull request is opened or updated, PR Explainer
reads the diff and posts a comment that explains what changed in plain English, flags likely
bugs and security issues, and suggests questions a reviewer should ask.

> **Status:** working and deployed. Phases 0–2 of the [build plan](./PLAN.md) are complete;
> Phase 3 (reliability) is in progress.

## What it does

- **Automatic reviews on GitHub:** installed as a GitHub App, it reviews pull requests when they
  are opened, reopened or updated, and posts the result as a comment.
- **Paste-a-diff page:** `/review` lets anyone paste a diff and see the review in the browser.
- **Structured reviews:** every review has the same shape: a summary, risks (each with a file,
  line, severity and explanation) and questions for the author.
- **Focused on real problems:** bugs, security issues, unhandled errors and edge cases, not
  style nitpicks. It is told not to invent problems when there are none.
- **Skips noise:** lockfiles, generated files and binaries are removed before review.

Example comment:

```markdown
## 🤖 PR Explainer review

### Summary
Adds a searchUsers(name) function that queries the users table.

### Risks (1)
- 🔴 **HIGH: SQL injection via string interpolation** in `users.js:9`
  The name is inserted directly into the SQL string. Use a parameterised query instead.

### Questions for the author (1)
- Is this function reachable from user input, such as an HTTP endpoint?
```

## How it works

```
PR opened or updated on GitHub
  → GitHub sends a webhook to POST /api/github/webhook
  → the HMAC-SHA256 signature is verified (fake requests get 401)
  → the app replies 202 immediately, then in the background:
      → logs in as the GitHub App and downloads the diff
      → skips lockfiles, generated and binary files; checks the size limit
      → sends the diff to Claude with a system prompt and a Zod output schema
      → formats the review as Markdown and posts it as a PR comment
```

The website and the webhook share the same review function (`src/lib/review/review-diff.ts`),
so both get identical reviews.

## Design decisions

- **Structured output instead of free text.** Claude must answer in a schema defined once with
  Zod, so the app can rely on the shape of every review. Unknown file names or lines are `null`
  rather than invented placeholders.
- **Reply first, review later.** GitHub expects a webhook reply within about 10 seconds, but a
  review can take a minute, so the route replies `202` and does the work with Next.js `after()`.
- **Signature verification before anything else.** The webhook URL is public, so every request
  is checked with a constant-time comparison before its contents are trusted.
- **Prompt injection defence.** Anyone who opens a pull request writes text the model reads.
  The diff is treated as untrusted data; attempts to instruct the reviewer are reported as a
  high-severity risk. The app can only post comments, so it has no power to approve or merge.
- **Cost control.** Lockfiles and generated files are skipped, diffs over 100,000 characters are
  refused before calling the model, and the GitHub App is installed only on chosen repositories.
- **Least privilege.** The GitHub App only has read and write access to pull requests.

## Tech stack

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**
- **Claude API** (`@anthropic-ai/sdk`) with structured outputs validated by **Zod**
- **GitHub App** + **Octokit** for webhooks, authentication, diffs and comments
- **Vitest** for tests and **GitHub Actions** for CI
- **Vercel** for hosting

## Getting started

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Then open http://localhost:3000 and go to **Try it out** (`/review`).

### Environment variables

| Variable | Used for |
|---|---|
| `ANTHROPIC_API_KEY` | Calling Claude (needed for any review) |
| `GITHUB_APP_ID` | Logging in as the GitHub App |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | The app's private key (`.pem`) encoded as one Base64 line |
| `GITHUB_WEBHOOK_SECRET` | Verifying webhook signatures; must match the GitHub App settings |

Only `ANTHROPIC_API_KEY` is needed for the paste-a-diff page. To turn the private key into one
line in PowerShell:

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

## Testing

59 automated tests run in CI on every push and pull request, together with lint, type check and
build. Claude and GitHub are replaced with fakes in tests, so they are fast, free and need no
network. They cover input validation, file filtering and diff splitting (including Windows line
endings), signature verification, the comment format, and both API routes, including what is
actually sent to the model and that the webhook replies before doing the review.

## Project structure

```
src/
  app/
    page.tsx                  Home page
    review/                   Paste-a-diff page (form + result display)
    api/review/               POST endpoint used by the page
    api/github/webhook/       GitHub webhook: verify, reply 202, review in the background
  lib/
    diff-filter.ts            Which files are worth reviewing
    review/
      review-diff.ts          Shared review logic: filtering, size limit, Claude call
      schema.ts               Zod schema for a review
      diff.ts                 Splits a diff into one patch per file
      format.ts               Formats a review as a Markdown comment
    github/
      verify-signature.ts     Webhook signature check
      app.ts                  GitHub App login, fetching diffs, posting comments
.github/workflows/ci.yml      Lint, type check, tests and build on every push
```

## Roadmap

See [PLAN.md](./PLAN.md). Next up: one review per commit (no duplicate comments), cost tracking,
and background jobs with automatic retries.
