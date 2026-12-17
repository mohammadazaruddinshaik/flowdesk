# FlowDesk

FlowDesk is a role-based request workspace. Creators save, submit and cancel their requests. Reviewers decide submitted requests and inspect past decisions. See [requirements](REQUIREMENTS.md), [architecture](ARCHITECTURE.md) and [working agreements](AGENTS.md).

## Install and run

Use Node.js 22 LTS (22.14 or newer) and npm. For an isolated local demo, start a single development server with an explicit mode override. This leaves any existing Supabase configuration file untouched.

```sh
npm ci
FLOWDESK_MODE=demo npm run dev -- --hostname localhost
```

Open http://localhost:3000/sign-in and choose Creator A, Creator B or Reviewer. Sign out and switch accounts to inspect visibility. Use separate browser profiles for simultaneous sessions. Data and opaque sessions are process-local and reset on restart. Use a single local dev server. Do not expose it through a tunnel or reverse proxy.

Demo requires explicit FLOWDESK_MODE=demo in development. For normal Supabase use, stop that process and run npm run dev with the settings below. Demo accepts loopback hosts only. Production builds can be compiled without credentials. Running a production server requires Supabase mode and an HTTPS origin. There is no fallback to demo on production, Vercel, Render or Netlify.

## Supabase setup

1. Create a fresh Supabase project in the dashboard. Save the database password privately. Use a separate disposable project for integration tests.
2. In SQL Editor, run [the initial migration](supabase/migrations/202612170001_flowdesk.sql) once as the project postgres role, then run [the writer identity migration](supabase/migrations/202612170002_writer_identity.sql) as postgres. It creates enums, tables, policies, a restricted function owner and two RPCs in one transaction. Do not use a privileged key in the application.
3. In Authentication, enable email/password sign-in under Providers. Disable public signup for a provisioned-only deployment. Under Users, use Add user → Create new user three times. Use two Creator accounts and one Reviewer account with separate strong passwords. Confirm their emails or use Auto Confirm for test accounts. Copy their user UUIDs.
4. In SQL Editor, replace every placeholder below with its corresponding UUID and execute once. Only an administrator should manage these roles.

```sql
insert into public.profiles (id, role) values
  ('<CREATOR_A_UUID>', 'CREATOR'),
  ('<CREATOR_B_UUID>', 'CREATOR'),
  ('<REVIEWER_UUID>', 'REVIEWER');
select id, role from public.profiles order by role, id;
```

5. From the project Connect dialog and Settings → API Keys, copy the project URL and publishable key. Set the following in an ignored .env.local file for local use or in the Vercel project environment before building and deploying. Use the project's HTTPS URL and current sb_publishable_ key. Never paste real values into .env.example.

```dotenv
FLOWDESK_MODE=supabase
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<replace>
```

6. Restart the development server. The email/password form replaces the account chooser. Sign in with each provisioned account. An account without a profile must be denied access. See the [Supabase SSR guide](https://supabase.com/docs/guides/auth/server-side/nextjs) for cookie handling.

## Repair an existing managed project

If the original migration was already applied, do not rerun it. In SQL Editor as postgres, run each complete file separately.

1. Run [the privilege report](supabase/checks/writer_access.sql) and [the rollback-only workflow check](supabase/checks/workflow_smoke.sql). The latter simulates authenticated subjects using one provisioned Creator and Reviewer. It tests database authorization, not browser login. It does not persist a sample. Run the full script including ROLLBACK.
2. If the diagnostic reports create_draft 42501 permission denied for schema auth or function uid, run [202612170002_writer_identity.sql](supabase/migrations/202612170002_writer_identity.sql). If the check passes before migration or returns a different error, investigate the specific failure before changing permissions.
3. Rerun both checks. Expect both_use_helper and all application permissions checks to be true. Direct writer Auth usage and UID execute may stay false. Expect PASS for draft, submission and approval. Then test the browser flow below. In development, database failures log only an operation, allowlisted code and sanitized category with the prefix [FlowDesk DB].

The [managed Auth schema grant limitation](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7) can leave a writer without schema usage despite a successful migration. The repair exposes only the current caller UUID to the writer via a private helper. It preserves direct-write restrictions, role checks and RLS.

## Verify the workspace

1. In Creator A, select New request and save a draft. Check the wording before saving. Saved text is final. Open details and submit for review.
2. Sign in as Creator B in another browser profile and confirm the item is absent. Sign in as Reviewer to inspect the submitted item. Approve or reject and confirm. Check Decision history.
3. Return to Creator A and refresh. Verify the decision and last update. Try cancelling a separate draft and a submitted request. Use search, the metric cards, navigation and status selector to narrow the list.
4. Timestamps are UTC. The progress indicator shows workflow steps, without invented event times. History shows final decisions across the visible workspace, not an audit log.

## Optional AI drafting

Set AI_API_KEY and AI_MODEL in the server environment and restart. Use an OpenAI project API key and a model supporting [structured output via Responses](https://developers.openai.com/api/docs/guides/structured-outputs). Keep both values server-side. No additional SDK or database migration is required.

Open New request → Draft with AI. Only Generate suggestion sends the supplied notes to OpenAI. Leave confidential information out. Review the preview, choose whether to populate the form, edit and save separately. A missing provider or failed request leaves manual entry available. To disable extraction, leave these settings blank.

## Verify the API

While signed in as Creator A, run these same-origin calls in the browser console on the FlowDesk page. The browser supplies the session cookie and Origin. Do not share cookies.

```js
const post = async (path, data) => {
  const response = await fetch(path, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  return [response.status, await response.json()];
};
const [status, { data: draft }] = await post("/api/requests", {
  title: "Monitor", description: "Second screen for development"
});
console.log(status, draft); // 201, DRAFT, version 1
const path = "/api/requests/" + draft.id;
console.log(await (await fetch(path)).json());
console.log(await post(path + "/transitions", { action: "submit", expectedVersion: 1 }));
console.log(await fetch("/api/requests?status=SUBMITTED").then(r => r.json()));
```

Record the ID. Creator B should get 404 for its detail URL. As Reviewer, re-create the post helper above and use the recorded UUID in place of the placeholder.

```js
await post("/api/requests/<UUID>/transitions", { action: "approve", expectedVersion: 2 });
```

Expect APPROVED and version 3. Repeating the same call returns 409. After sign-out, GET /api/requests returns 401. Responses use data or error envelopes. All mutations require a matching Origin and application/json. See [API contracts](ARCHITECTURE.md#api-contract).

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
git diff --check
```

The local Vitest suite runs the migration in PGlite (single-session PostgreSQL with simulated Auth roles and auth.uid) and compares visibility and every transition with the TypeScript rules. It also uses isolated memory stores, mocked Next.js cookie/header boundaries and simulated Supabase responses. React Testing Library and jsdom exercise the workspace, and mocked provider responses cover extraction. The local tests do not need network access. It exercises the pure workflow, service, repository, validation and actual route functions.

### Live integration suite

Use a disposable Supabase project with the migration and users above. Tests create persistent synthetic requests, attempt writes that should be denied and sign out their own sessions. Never run against production. Put these settings in .env.integration.local (ignored), with test-only credentials.

```dotenv
TEST_SUPABASE_URL=
TEST_SUPABASE_PUBLISHABLE_KEY=
TEST_A_EMAIL=
TEST_A_PASSWORD=
TEST_B_EMAIL=
TEST_B_PASSWORD=
TEST_REVIEWER_EMAIL=
TEST_REVIEWER_PASSWORD=
```

Run `npm run test:integration`. The suite requires the settings and fails if they are missing. It checks anonymous access, profile escalation, direct writes, row visibility, forged inputs, stale versions and concurrent RPCs using independent clients. Delete the disposable project after testing if it is no longer needed.

### Live Playwright acceptance tests

Use the managed assessment project and three dedicated, provisioned accounts. These tests sign in through the application, write persistent synthetic records and exercise real workflow decisions. Never use a production tenant. Each new record has an `FD-E2E-` UUID title prefix. Tests do not delete records, act on unrelated requests or reset the database. Avoid simultaneous runs or manual changes to the same accounts during count checks.

1. Install dependencies with `npm ci` and the matching Chromium binary with `npx playwright install chromium` if needed.
2. Set `FLOWDESK_MODE=supabase`, the managed HTTPS project URL and publishable key in the ignored `.env.local`. Set `AI_API_KEY` and `AI_MODEL` for the paid test. This suite rejects demo mode. The local server expects a standard Supabase project hostname.
3. Add the following properties to the ignored `.env.e2e.local`, using distinct accounts with the specified roles. Quote passwords containing spaces or # characters. Restrict both local files with `chmod 600 .env.local .env.e2e.local`.

```dotenv
E2E_CREATOR_A_EMAIL=
E2E_CREATOR_A_PASSWORD=
E2E_CREATOR_B_EMAIL=
E2E_CREATOR_B_PASSWORD=
E2E_REVIEWER_EMAIL=
E2E_REVIEWER_PASSWORD=
```

Run from the repository root:

```sh
npm run test:e2e -- --list
npm run test:e2e
npm run test:e2e:report
```

The runner starts its own loopback-only Next.js development server on port 3219 from an isolated source copy in `playwright/.server/`. Leave the port free. No existing server is reused. Restart the suite after application changes. Login setup verifies the dashboard for each account and opens a separate session for logout. It writes session state to private temporary files, removed on normal teardown. Tests load independent browser contexts from those sessions. Browser requests supplement UI interactions for forbidden actions, stale versions and concurrent conflicts. Responsive checks cover desktop, phone and tablet layout and controls in Chromium, not physical devices or visual snapshots.

- `npm run test:e2e:headed` shows Chromium.
- `npm run test:e2e:ui` opens the interactive runner. Selecting a test again repeats its live effects.
- `npm run test:e2e -- --grep-invert @paid` omits the OpenAI case. The complete suite includes one generation attempt, no automatic retries. The AI case requires a working model, quota and network access.
- `npm run test:e2e:report` serves the latest local HTML report. Discovery or startup failures do not establish a test pass. Check the executed count and any setup error.
- `npm audit` and `npm audit --omit=dev` require npm registry access.

Keep reports, UI-mode diagnostics, session files and test results private. Normal runs disable tracing, screenshots and video. Do not enable verbose protocol logs or share artifacts containing authenticated data. If a process is forcibly killed, its private temporary session directory or isolated source copy may remain. A sandbox that denies loopback binding (EPERM), Chromium launch or external DNS cannot run this suite. Use a normal Mac terminal with network access in that case.
