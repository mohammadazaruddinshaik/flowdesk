# FlowDesk acceptance criteria

See [the compliance report](COMPLIANCE.md) for implementation evidence and release tasks.

## Source reconciliation

| Topic | PRD | Assignment email | Decision |
| --- | --- | --- | --- |
| Persistence | In-memory allowed, no infrastructure needed locally | Supabase and PostgreSQL required | Use Supabase Auth and Postgres for deployment, isolated memory mode locally. |
| AI | No use case specified | Structured LLM extraction required | Provide editable draft suggestions only. |
| Interface | Workflow stories | Responsive dashboards | Provide separate role views. |
| Delivery | Public GitHub, meaningful commits, README | Also live URL, recorded demo, form and walkthrough | Meet both sets of deliverables. |
| Timing | No concrete deadline | 48 hours from receipt and end of 18 December 2026 | Plan for the earlier cutoff. Confirm timezone and receipt time privately. |

The PRD allows cancellation before approval without defining rejected or repeated cancellation. Treat only drafts and submitted items as cancellable. Ownership, visibility, AI scope and terminal states below are project interpretations. The project brief additionally specifies strict typing, styling, authentication, tests, database controls and Vercel compatibility.

## Workflow and access

- [x] Each authenticated user has an ID and one trusted role. Anonymous access fails. Client-supplied identity, role, owner and status cannot override server decisions.
- [x] A Creator can create a request with required, trimmed, nonblank title and description. The server assigns ID, createdBy and DRAFT. Invalid or missing fields produce field errors and no write.
- [x] Creators list and inspect only their own requests across all states. Reviewers see all SUBMITTED, APPROVED and REJECTED records. DRAFT and CANCELLED remain private to the owner. Apply identical visibility to filters, counts and detail reads.
- [x] Only the following changes succeed. All other role, owner or state combinations fail without changing data.

| Actor | From | Action | To |
| --- | --- | --- | --- |
| Owning Creator | DRAFT | submit | SUBMITTED |
| Owning Creator | DRAFT | cancel | CANCELLED |
| Owning Creator | SUBMITTED | cancel | CANCELLED |
| Reviewer | SUBMITTED | approve | APPROVED |
| Reviewer | SUBMITTED | reject | REJECTED |

- [x] APPROVED, REJECTED and CANCELLED are final. No reopen, repeated actions, arbitrary updates or deletion. Simultaneous decisions against the same version produce exactly one successful write.

## Experience

- [x] Creator dashboard shows own status counts, creation form, request list, status labels and eligible submit/cancel controls.
- [x] Reviewer dashboard defaults to the submitted queue with detail, approve/reject controls and status filtering over visible records.
- [x] Both views work on mobile and desktop with readable labels, keyboard access, restrained styling, loading, empty, success and actionable error states. Refresh stale data after conflicts.
- [x] A Creator can explicitly extract title and description from prose, edit both and save separately. Invalid model output, missing configuration and provider errors preserve manual entry. AI cannot mutate requests or authorize actions.

## Engineering and evidence

- [x] Next.js App Router, strict TypeScript, Tailwind CSS and optional shadcn/ui components. Route Handlers expose list, detail and command APIs. Keep HTTP, Zod validation, domain logic and persistence separate.
- [x] Central transition validator, server authorization, structured errors and correct HTTP codes cover all endpoints. PostgreSQL policies and write controls enforce the same restrictions for direct clients.
- [x] Local demo needs no external services. No secrets or private source documents in Git.
- [ ] Verify the deployed Vercel application with persistent storage.
- [x] Run lint, type checking, production build and Vitest. Cover every transition, wrong roles, foreign owners, malformed inputs, terminal states, concurrent writes and AI failures.
- [ ] Verify direct-client restrictions against an isolated managed project before release.

## Submission checklist

- [ ] Publish a clean public GitHub repository with meaningful commits and a README describing setup, variables, assumptions, architecture and design choices.
- [ ] Verify the deployed URL and record a short walkthrough demonstrating both roles and extraction. Submit repository, deployment and video links through the official form before the cutoff.
- [ ] Prepare for the separate 30-minute walkthrough. Keep correspondence and the private form link outside the repository.
