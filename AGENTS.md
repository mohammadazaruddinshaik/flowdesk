# FlowDesk working agreements

- Phase 1 ends at the scaffold. Wait for architecture review before adding database, authentication, workflow, dashboards or AI.
- Read REQUIREMENTS.md and ARCHITECTURE.md first. Keep decisions and README setup instructions current. Flag conflicting requirements.
- Use strict TypeScript, App Router, Tailwind and small components. Prefer server components. Add client boundaries only for interaction. Keep keyboard access and mobile layouts usable.
- Keep src/app/api handlers thin. Separate strict Zod schemas, pure workflow rules, services and adapters. Avoid generic mutation endpoints and new frameworks.
- Resolve identity and role on the server. Enforce ownership, visibility, RLS, restricted RPC writes and atomic version checks. Keep demo data isolated from production.
- Treat model output as untrusted suggestions. Require manual review and preserve manual creation on failure.
- Add Vitest cases alongside behavior changes, including denial paths and races. Run npm run lint, npm run typecheck, npm run build and the test suite when configured. Report actual outcomes and blockers.
- Never stage docs/, recruitment material, real environment files, credentials, logs or build output. Use placeholders in .env.example. Inspect staged changes and make focused commits. Do not publish or submit without explicit authorization.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
