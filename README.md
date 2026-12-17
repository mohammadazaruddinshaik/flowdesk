# FlowDesk

Request management backend with a minimal sign-in page and authenticated API inspection. See [requirements](REQUIREMENTS.md), [architecture](ARCHITECTURE.md) and [working agreements](AGENTS.md). Dashboard and AI provider work are deferred.

## Install and run

Use Node.js 22 LTS (22.14 or newer) and npm. This checkout needs a one-time install of the runtime packages missing from the offline cache. Run from the project root with npm registry access.

```sh
npm ci
npm install @supabase/supabase-js@2 @supabase/ssr server-only
npm run dev -- --hostname localhost
```

Once the three dependencies are recorded in package.json and package-lock.json, subsequent clean installs only need npm ci. No Supabase project or credentials are needed for demo mode.

Open http://localhost:3000/sign-in and choose Creator A, Creator B or Reviewer. Sign out and switch accounts to inspect visibility. Use separate browser profiles for simultaneous sessions. Data and opaque sessions are process-local and reset on restart. Use a single local dev server. Do not expose it through a tunnel or reverse proxy.

Local development defaults to demo. If .env.local exists, set FLOWDESK_MODE=demo and restart. Demo accepts loopback hosts only. Production builds can be compiled without credentials. Running a production server requires Supabase mode and an HTTPS origin. There is no fallback to demo on production, Vercel, Render or Netlify.

## Supabase setup

1. Create a fresh Supabase project in the dashboard. Save the database password privately. Use a separate disposable project for integration tests.
2. In SQL Editor, run [the migration](supabase/migrations/202612170001_flowdesk.sql) once as the project postgres role. It creates enums, tables, policies, a restricted function owner and two RPCs in one transaction. Do not use a privileged key in the application.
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

The local Vitest suite runs the migration in PGlite (single-session PostgreSQL with simulated Auth roles and auth.uid) and compares visibility and every transition with the TypeScript rules. It also uses isolated memory stores, mocked Next.js cookie/header boundaries and simulated Supabase responses. It does not need network access. It exercises the pure workflow, service, repository, validation and actual route functions.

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
