# FlowDesk compliance report

The application implements the workflow and delivery features described in the [acceptance criteria](REQUIREMENTS.md). Public delivery is pending. The original documents and submission form stay private.

## Implementation evidence

| Requirement | Status and evidence |
| --- | --- |
| Next.js App Router, strict TypeScript, modular backend | Implemented. [Route Handlers](src/app/api), [domain service](src/domain/service.ts) and [repositories](src/server) separate HTTP, business rules and storage. Lint, type checking and production build passed. |
| User identity, trusted roles and ownership | Implemented. [SSR sessions](src/server/auth.ts) and [profile lookup](src/server/supabase.ts) resolve the actor. Live tests covered sign-in, logout, anonymous protection and Creator isolation. |
| Draft with required title and description | Implemented. [Zod schemas](src/domain/validation.ts) reject missing, blank, oversized and unknown fields. Live tests covered validation, creation and persistence after reload. |
| Creator submission and cancellation | Implemented. [Workflow tests](e2e/workflow.spec.ts) cover owner submission, both cancellation paths and inaccessible records. |
| Reviewer approval and rejection | Implemented. Reviewers confirm a decision on a submitted request. Both paths, history and terminal states passed live testing. |
| Centralized backend transition rules | Implemented. [Pure validator](src/domain/workflow.ts) and [SQL parity tests](src/server/migration.test.ts) cover all 60 actor, state and action combinations. |
| API retrieval, validation and structured errors | Implemented. List, filter, detail, creation and command contracts are documented in the [README](README.md#http-api). [HTTP tests](src/server/api.test.ts) cover authorization, field errors and redaction. |
| Managed Supabase and PostgreSQL | Implemented. [Migrations](supabase/migrations) enforce RLS and restricted writes. The project owner confirmed the managed workflow check. Direct-grant assertions ran in embedded PostgreSQL. The separate [managed integration suite](integration/supabase.test.ts) has no recorded result here. |
| Concurrent changes | Implemented. Version checks and row locks serialize mutations. Live tests covered stale state and competing approve, reject and cancel operations. |
| Responsive role-based dashboards | Implemented. [Browser tests](e2e/dashboard.spec.ts) cover desktop, phone and tablet viewports, counts, search, sorting, filtering and details. |
| Structured LLM extraction | Implemented. [Server adapter](src/server/extraction.ts) validates a two-field suggestion. The saved targeted Playwright run passed extraction, editable fields, save and reload. Component tests cover manual fallback. |
| Infrastructure-free local execution | Implemented. Development-only synthetic sessions share an in-memory store. [Local tests](src/server/api.test.ts) verify demo behavior and fail-closed production settings. |
| README, assumptions, setup, variables, design choices and meaningful commits | Included in [README](README.md), [architecture](ARCHITECTURE.md) and Git history. |

**Evidence scope.** Final local verification passed 187 Vitest tests across five files. The project owner reported 11 passes in the original 12-case live run. The outstanding AI case passed separately after the label fix. This is evidence across two runs. It does not establish a hosted Vercel result.

**Assumptions.** Creators see only their own requests. Reviewers see submitted and decided records across Creators. Drafts and submissions are cancellable by the owner. Approval, rejection and cancellation are final. Extraction assists drafting only. The local memory adapter satisfies offline review while the hosted application requires Supabase.

## Outstanding delivery requirements

- Publish the reviewed public GitHub repository.
- Deploy and verify a working HTTPS application with Supabase and AI enabled.
- Record the [short demo](DEMO.md). Submit the repository, deployment and video links through the private form before the earlier stated cutoff.
- Be ready for the separate 30-minute walkthrough.
