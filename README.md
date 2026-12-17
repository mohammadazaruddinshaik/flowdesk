# FlowDesk

Phase 1 contains a Next.js application shell. Authentication, persistence, workflow, AI and tests are pending architecture review.

See [acceptance criteria and assumptions](REQUIREMENTS.md), [design decisions](ARCHITECTURE.md) and [contributor guidance](AGENTS.md).

## Local setup

Use Node.js 22 LTS and npm. Run `npm install` and then `npm run dev`. Open http://localhost:3000 to see the FlowDesk heading. The first successful install should generate a package-lock.json to review and commit. Use `npm ci` thereafter.

Run `npm run lint`, `npm run typecheck` and `npm run build` for verification. After a successful build, `npm start` serves the production bundle.

## Configuration

The shell needs no environment variables. [.env.example](.env.example) reserves these names for later phases. Keep local values in .env.local.

| Variable | Planned use |
| --- | --- |
| FLOWDESK_MODE | demo for local memory storage or supabase for persistent deployments |
| NEXT_PUBLIC_SUPABASE_URL | Supabase project URL |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Client publishable key |
| AI_API_KEY | Optional server-only provider secret |
| AI_MODEL | Optional extraction model identifier |
