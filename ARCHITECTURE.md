# FlowDesk architecture

The approved backend uses one Next.js deployment and two interchangeable storage implementations. The protected dashboard loads visible records from the service. Search, metrics, status filtering and paging operate on that scoped snapshot. Refresh and window focus reload it. Each transition submits the displayed version. Conflicts reload data without replaying the operation.

## Implementation boundaries

- The root page verifies the session before rendering the role-aware workspace. The public sign-in page uses server actions for password sign-in and local sign-out. No browser Supabase client is needed. The SSR client uses getUser and reads the caller’s own profile. Next.js Proxy refreshes cookies for root page renders. Route Handlers and server actions manage their own cookie updates. Authorization always runs at the data boundary.
- Only development on a loopback host may use synthetic accounts. A random session token expires after eight hours. The server stores the identity and accepts only predefined account labels during local sign-in. Production requires explicit Supabase mode, HTTPS project URL and publishable key at runtime. Both pages render dynamically.
- The API accepts JSON bodies up to 80 KiB, checks same-origin mutations, rejects duplicate status filters and marks responses private and no-store. List responses contain items and counts. Counts ignore the selected filter and include only visible rows. The Supabase adapter reads ordered pages before aggregation. For larger datasets move aggregation and pagination into the database.
- The migrations implement create_draft(payload jsonb) and transition_request(request_id uuid, payload jsonb). The restricted writer owns functions only. Each call checks the Supabase identity, scoped profile and exact JSON shape. FD401, FD403, FD404, FD409, FD410 and FD422 map to authentication, authorization, visibility, stale version, invalid transition and validation errors respectively. Unknown errors are redacted.
- Local tests and live integration tests are separate. See [setup and verification](README.md).

## Request path

1. Server components render the initial dashboard using the same services as the API. Client components handle forms, filters and pending actions. Tailwind provides layout and focus states. Forms use native controls and dialogs with Lucide icons.
2. Route Handlers check the session, validate JSON, path and query with strict Zod schemas, call services and translate typed failures. Reject cross-origin cookie mutations, require JSON and bound body size. Keep authenticated responses private and uncached.
3. Resolve the user from a verified Supabase Auth session on each request. Load one provisioned role by user ID. Deny missing profiles. Never use editable metadata, form values or forwarded identity headers.
4. Services scope reads, enforce role and ownership and call a pure validateTransition(actor, request, action) function. It returns the new status or a typed denial. Keep the five edges in [the acceptance matrix](REQUIREMENTS.md) as the full allowlist. Only owners submit or cancel. Only reviewers decide. No outgoing terminal edges.
5. A repository provides list, find, createDraft and transition operations. Inject the repository and actor resolver at the server boundary. Keep SQL, provider SDKs and HTTP objects outside domain code.

## API contract

| Method and path | Input | Success |
| --- | --- | --- |
| GET /api/requests | Optional status enum | 200 visible items and counts across visible statuses |
| GET /api/requests/{id} | UUID | 200 request |
| POST /api/requests | title, description | 201 saved draft |
| POST /api/requests/{id}/transitions | action and expectedVersion | 200 updated request |
| POST /api/drafts/extract | text | 200 editable title and description |

Limits after trimming are 1–160 characters for title, 1–5000 for description and 1–6000 for extraction input. Reject unknown keys. Accept only submit, cancel, approve or reject and a positive integer version. No general status setter.

Return data under a data key. Failures use an envelope such as
`{"error":{"code":"INVALID_TRANSITION","message":"Only drafts can be submitted."}}`.
Include field errors for validation. Map malformed JSON to 400, missing identity to 401, forbidden operations to 403, missing or invisible rows to 404, invalid state or stale version to 409 and invalid fields to 422. Use 429 for throttling, 502 for invalid provider responses and 503 for unavailable extraction. Redact internal errors and return 500 for unexpected failures.

## PostgreSQL and trust boundary

| Relation | Columns and constraints |
| --- | --- |
| profiles | id UUID primary key referencing auth.users, role required enum CREATOR or REVIEWER |
| requests | id UUID generated primary key, created_by required profiles FK, title and description required with trimmed length checks, status required enum default DRAFT, version positive integer default 1, created_at and updated_at timestamptz |

Index (created_by, created_at) and (status, created_at). Map created_by to createdBy in API responses. Provision roles administratively. Do not expose profile writes.

Enable RLS on both tables. Anonymous users have no access. Authenticated users can read their own profile. For requests, Creator reads require matching auth.uid() and Reviewer reads allow only SUBMITTED, APPROVED or REJECTED. This supports decision history while excluding drafts and withdrawn work. Derive statistics from scoped reads.

Revoke direct table writes from public, anonymous and authenticated clients. Use the caller's authenticated Supabase client for reads and narrowly scoped create and transition RPCs. No service key in the app. Grant execution only to authenticated callers after revoking default public execution. Use SECURITY DEFINER with a dedicated least-privileged owner, fixed empty search path, qualified objects and explicit policies for that owner. Treat each RPC as independently callable. The writer resolves auth.uid() through flowdesk_private.current_user_id(), a private identity-only helper. Recheck identity, trusted role, inputs, ownership and state inside the transaction. Never accept a target status or owner. Creation always assigns the caller and DRAFT.

For transitions lock the request row, verify visibility and version, derive the target from the same allowed edges and update only status, timestamp and version with a version predicate. A competing decision waits and then fails on stale version or lost visibility. Return 404 if visibility is lost. A failed check rolls back. Exercise the TypeScript and SQL rules against the same matrix to catch drift. Test direct writes, profile escalation, forged RPC inputs and concurrent approve/reject/cancel with separate sessions.

## Optional extraction

The server calls OpenAI Responses over HTTPS with store disabled, a strict JSON schema and a 15-second timeout. AI_API_KEY and AI_MODEL are server-only. Both must be configured. A process-local limiter permits five attempts per authenticated Creator per minute. Instances have independent counters, so use provider spending controls for deployed workloads. The suggestion appears separately until the Creator applies it.

Only a Creator's explicit action sends the supplied prose to a server-only provider adapter. Use a bounded timeout, per-user throttling and structured output with no tools. Treat prose and output as untrusted. Parse with the same strict title and description schema. Render plain text for review and allow edits before a separate create call. Preserve existing form data on failure. Avoid logging prompts, responses and secrets. No provider access to repositories or role decisions.

## Local mode and deployment

Explicit FLOWDESK_MODE=demo enables local development with seeded synthetic accounts including two Creators and a Reviewer. A local-only account chooser selects a fixture through a server-managed session with an opaque HttpOnly cookie. Resolve the role from the fixture. Share a process-local store across those accounts, reset on restart and isolate each test store. Perform version check and mutation synchronously without awaiting between them. Reuse the same services, validators and visibility rules. Disable extraction without credentials.

Hosted environments must require Supabase mode and valid configuration, with no fallback to fixtures. Disable demo routes there. Keep AI credentials server-only. Use Node runtime Route Handlers on Vercel and store durable state in Postgres. Run Vitest service and repository contract tests locally and a separate Supabase integration suite before deployment.
