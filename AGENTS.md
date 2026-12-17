# FlowDesk working agreements

- Phase 1 ends at the scaffold. Wait for architecture review before adding database, authentication, workflow, dashboards or AI.
- Read REQUIREMENTS.md and ARCHITECTURE.md first. Keep decisions and README setup instructions current. Flag conflicting requirements.
- Use strict TypeScript, App Router, Tailwind and small components. Prefer server components. Add client boundaries only for interaction. Keep keyboard access and mobile layouts usable.
- Keep src/app/api handlers thin. Separate strict Zod schemas, pure workflow rules, services and adapters. Avoid generic mutation endpoints and new frameworks.
- Resolve identity and role on the server. Enforce ownership, visibility, RLS, restricted RPC writes and atomic version checks. Keep demo data isolated from production.
- Treat model output as untrusted suggestions. Require manual review and preserve manual creation on failure.
- Add Vitest cases alongside behavior changes, including denial paths and races. Run npm run lint, npm run typecheck, npm run build and the test suite when configured. Report actual outcomes and blockers.
- Never stage docs/, recruitment material, real environment files, credentials, logs or build output. Use placeholders in .env.example. Inspect staged changes and make focused commits. Do not publish or submit without explicit authorization.
