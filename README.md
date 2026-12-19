# FlowDesk

FlowDesk lets a Creator prepare a request, submit it for review and track the decision. Reviewers work from a shared queue and confirm approvals or rejections. The server checks every action against the current user, request owner, status and version.

**Try it locally** with Node.js 22.14+ and npm. From a clean checkout, run these commands in a macOS or Linux shell.

```sh
npm ci
FLOWDESK_MODE=demo npm run dev -- --hostname localhost
```

Open [the local sign-in page](http://localhost:3000/sign-in). Choose **Creator A**, save a draft and submit it. In a separate browser profile, choose **Reviewer** and approve it. Refresh Creator A’s list to see the decision. **Creator B** cannot see the request.

Demo mode needs no database, containers, cloud accounts or AI key. It uses opaque, eight-hour sessions and an in-memory store shared by one development process. Restarting clears the store. Keep it on loopback. Production rejects demo mode.

[Architecture](ARCHITECTURE.md) · [Acceptance criteria](REQUIREMENTS.md) · [Compliance report](COMPLIANCE.md) · [Demo script](DEMO.md)

## Live Demo & Evaluation Credentials

Sign in at [https://flowdesk-beta-topaz.vercel.app](https://flowdesk-beta-topaz.vercel.app). These are shared, disposable evaluation accounts. Use fictional data and a unique prefix for your request titles. Sign out between accounts or use separate browser profiles.

| Account | Email | Password |
| --- | --- | --- |
| Creator A | `creator.eval@flowdesk.example` | `Creator123` |
| Creator B | `creator2.eval@flowdesk.example` | `Creator123` |
| Reviewer | `reviewer.eval@flowdesk.example` | `Reviewer123` |

1. **Create a request.** As Creator A, open **New request**, enter a title and description, and save the draft.
2. **Try AI drafting.** For a second request, choose **Draft with AI** and describe what you need. Generate a suggestion, review it, apply it, and edit the title before saving. If AI is unavailable, enter both fields manually.
3. **Submit and check ownership.** Submit both drafts. As Creator B, search for your prefix and verify that neither request appears.
4. **Approve and reject.** As Reviewer, refresh the submitted queue and search for your prefix. Approve the first request and reject the second, confirming each decision. Refresh Creator A’s dashboard to verify both outcomes.
5. **Cancel a submission.** As Creator A, create and submit a third request, then cancel it before review. Verify that it shows as **Cancelled** for Creator A and disappears from the Reviewer’s queue after refresh.

## What each role can do

| Role | Workspace | Permitted actions |
| --- | --- | --- |
| Creator | Own requests in all five states, with counts and status tracking | Write a draft manually or review an AI suggestion, save, submit or cancel |
| Reviewer | All submitted requests and past approvals and rejections | Inspect a submission and confirm one final decision |

Both dashboards support search by title or description, filtering, sorting, pagination and responsive navigation. Details show the current state, creation time and last update in UTC.

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Creator saves
    DRAFT --> SUBMITTED : Owner submits
    DRAFT --> CANCELLED : Owner cancels
    SUBMITTED --> CANCELLED : Owner cancels
    SUBMITTED --> APPROVED : Reviewer approves
    SUBMITTED --> REJECTED : Reviewer rejects
    APPROVED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

**Workflow assumptions.** Only the owning Creator may cancel a draft or submission. Rejected requests retain the decision. All three final states are immutable. Text is editable before saving. Saved requests cannot be rewritten, reopened or deleted. Drafts and cancellations stay private to the Creator. Decision history shows final records, without a per-event audit trail.

## Architecture and stack

Next.js 16 App Router, React 19, strict TypeScript, Tailwind CSS, Lucide, Zod, Supabase Auth and PostgreSQL. Testing uses Vitest, React Testing Library, PGlite and Playwright.

```mermaid
flowchart TD
    Browser[Browser] --> UI[App Router pages and server actions]
    Browser --> API[Route Handlers and Zod]
    UI --> Auth[Server session and trusted role]
    API --> Auth
    Auth --> Service[Request service]
    Service --> Rules[Pure transition validator]
    Service --> Repo[Repository interface]
    Repo --> Memory[Local memory store]
    Repo --> DB[Supabase PostgreSQL with RLS and restricted RPCs]
    Auth -->|Creator explicitly requests a suggestion| AI[Server-only OpenAI adapter]
    AI --> Preview[Validated editable preview]
```

- **Identity.** Supabase SSR uses cookies. Next.js Proxy refreshes the page session. The server verifies the user with `auth.getUser()` and reads the provisioned role from `profiles`. A missing profile denies access. The client cannot set identity, owner, role or target status.
- **Database access.** Row Level Security (RLS) scopes reads. Authenticated clients cannot write tables directly. The caller’s session invokes `create_draft` or `transition_request`. These functions repeat authorization and input checks using a restricted writer and a private helper for the caller’s UUID. No service-role key is required.
- **Concurrency.** The service checks [the allowed transitions](src/domain/workflow.ts). PostgreSQL locks the row, rechecks the expected version and state, then increments the version once in the same transaction. A losing operation returns 409, or 404 if visibility was lost. The UI reloads without replaying the decision. The memory store checks and writes synchronously.
- **Scale.** The service reads the visible set in batches. Search, sorting, counts and pagination use that snapshot. Refresh or refocus to load changes. Larger datasets would need database-side filtering and aggregation.

## Supabase setup

For a **new project**, create a managed Supabase project and use SQL Editor as `postgres`. Run each complete file in this order.

1. [Schema, policies and RPCs](supabase/migrations/202612170001_flowdesk.sql)
2. [Restricted writer identity helper](supabase/migrations/202612170002_writer_identity.sql)

Do not reapply the initial migration to an existing project. The second migration addresses [restricted access to the managed Auth schema](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7).

Under **Authentication → Providers**, enable email/password. Disable public signups for a provisioned workspace. Under **Users → Add user**, create and confirm three separate test users. Keep passwords private. Substitute their Auth UUIDs below and run once in SQL Editor.

```sql
insert into public.profiles (id, role) values
  ('<CREATOR_A_UUID>', 'CREATOR'),
  ('<CREATOR_B_UUID>', 'CREATOR'),
  ('<REVIEWER_UUID>', 'REVIEWER');
```

Check [writer access](supabase/checks/writer_access.sql) and run the [workflow smoke check](supabase/checks/workflow_smoke.sql) including its final rollback. The writer can operate without direct Auth schema access. Expect the helper check to be true and the workflow to reach approved version 3. This simulates database identities. Verify browser sign-in separately.

### Environment

Copy [.env.example](.env.example) to `.env.local` if it does not already exist. For managed mode use the project URL and publishable key from Supabase. Restart with `npm run dev` after changes.

| Variable | Required on Vercel | Purpose |
| --- | --- | --- |
| `FLOWDESK_MODE` | Yes | Set to `supabase`. Only local development accepts `demo`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | HTTPS project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Publishable key with the `sb_publishable_` prefix |
| `AI_API_KEY` | For AI | Server-only OpenAI project key |
| `AI_MODEL` | For AI | Server-only model identifier supporting Responses structured output |

Set all five for the complete demonstration. Never put private keys in public variables. Keep local credentials, browser sessions and test artifacts out of Git.

### AI-assisted drafting

In **New request → Draft with AI**, enter nonconfidential notes and choose **Generate suggestion**. The server sends only those notes and drafting instructions to the [OpenAI Responses API](https://developers.openai.com/api/docs/guides/structured-outputs) with a strict two-field JSON schema, no tools and storage disabled. Zod validates the result. The Creator can inspect, apply and edit it before a separate save. Extraction cannot submit, approve or grant access.

Manual entry works without the provider. A 15-second timeout and five attempts per Creator per minute limit usage. The counter is per process, so configure provider spending controls for multi-instance deployments.

## HTTP API

Sign in first. Requests use the same-origin session cookie. POST requires a matching Origin and JSON body. Responses use `{ "data": ... }` or `{ "error": { "code": "...", "message": "..." } }` with field errors where applicable.

| Method | Path | Input or result |
| --- | --- | --- |
| GET | `/api/requests?status=SUBMITTED` | Optional status filter. Returns visible items and counts across visible statuses. |
| GET | `/api/requests/{id}` | Visible request by UUID |
| POST | `/api/requests` | `{"title":"Monitor","description":"Compare spreadsheets side by side."}` → 201 draft |
| POST | `/api/requests/{id}/transitions` | `{"action":"submit","expectedVersion":1}` → 200 updated record |
| POST | `/api/drafts/extract` | `{"text":"I need a monitor to compare spreadsheets."}` → 200 suggested title and description |

Use the version returned by the latest read for `submit`, `cancel`, `approve` or `reject`. Trimmed limits are 160 characters for title, 5,000 for description and 6,000 for AI notes. Unknown fields are rejected. Errors include 400 malformed request, 401 missing session, 403 forbidden, 404 missing or hidden, 409 conflict and 422 validation. Extraction can also return 429, 502 or 503.

## Testing

```sh
npm run lint
npm run typecheck
npm test
npm run build
git diff --check
```

The default suite needs no live services. It exercises the UI, API, role and ownership rules, concurrency and migrations in embedded PostgreSQL with simulated Auth identities. PGlite cannot verify independent database sessions. Run `npm audit` and `npm audit --omit=dev` with registry access for current dependency checks.

### Live tests

Use dedicated accounts and an isolated managed test project. Live tests write persistent synthetic records. Do not use production data. The browser suite starts a separate local Next.js server on port 3219, verifies real sign-ins and uses independent Chromium contexts.

Set the six names below in an ignored `.env.e2e.local`. Keep managed settings in `.env.local`. Restrict both files to the owner. Never share session files, diagnostics or HTML reports publicly.

```dotenv
E2E_CREATOR_A_EMAIL=
E2E_CREATOR_A_PASSWORD=
E2E_CREATOR_B_EMAIL=
E2E_CREATOR_B_PASSWORD=
E2E_REVIEWER_EMAIL=
E2E_REVIEWER_PASSWORD=
```

```sh
npx playwright install chromium
npm run test:e2e -- --grep-invert @paid
npm run test:e2e -- --grep @paid
npm run test:e2e:report
```

The second test command makes one paid extraction attempt. Alternatively, `npm run test:e2e` runs both groups. Use `test:e2e:headed` or `test:e2e:ui` with npm for debugging. Tests use unique titles and leave records intact. Browser automation requires loopback access and external connectivity.

For direct RLS, RPC and concurrent database checks, run `npm run test:integration` with an ignored `.env.integration.local` containing `TEST_SUPABASE_URL`, `TEST_SUPABASE_PUBLISHABLE_KEY`, `TEST_A_EMAIL`, `TEST_A_PASSWORD`, `TEST_B_EMAIL`, `TEST_B_PASSWORD`, `TEST_REVIEWER_EMAIL` and `TEST_REVIEWER_PASSWORD`. This suite attempts writes that should be denied. Use a disposable project.

## Vercel deployment

1. Review the Git history and publish the approved repository. In Vercel, choose **Add New → Project** and import it. Use the repository root, the [Next.js preset](https://vercel.com/docs/frameworks/full-stack/nextjs), Node.js 22.x, `npm ci` and `npm run build`. Leave the output directory at its framework default.
2. Configure the five [environment variables](#environment) for Production **before building**. Keep AI credentials server-only. Use separate test credentials and a test project for previews. Never upload local environment files or E2E logins. [Variable changes require a new deployment](https://vercel.com/docs/environment-variables).
3. Deploy over HTTPS. Set Supabase **Authentication → URL Configuration → Site URL** to the production origin. Restrict [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) to intended destinations. The current password flow needs no OAuth callback.
4. Verify the URL from a signed-out browser. Check that anonymous access redirects to sign-in, no demo selector appears, both roles can sign in and a submitted request persists through a decision and reload. Verify AI extraction once with synthetic notes. Share reviewer access through a private channel.
