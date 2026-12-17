import "server-only";
import type { User } from "../domain/workflow";
import { memoryRepository } from "./memory";

const accounts = [
  { label: "Creator A", id: "00000000-0000-4000-8000-000000000001", role: "CREATOR" },
  { label: "Creator B", id: "00000000-0000-4000-8000-000000000002", role: "CREATOR" },
  { label: "Reviewer", id: "00000000-0000-4000-8000-000000000003", role: "REVIEWER" },
] as const;

type Session = { label: string; actor: User; expires: number };
function store() {
  return { sessions: new Map<string, Session>(), repository: memoryRepository() };
}
const shared = globalThis as typeof globalThis & { flowdesk?: ReturnType<typeof store> };
export const demo = () => (shared.flowdesk ??= store());
export const labels = accounts.map(account => account.label);
export const cookieName = "flowdesk-demo";
export const lifetime = 8 * 3600;

export function startSession(label: unknown) {
  const account = accounts.find(a => a.label === label);
  if (!account) return;
  const { sessions } = demo();
  for (const [key, item] of sessions) if (item.expires <= Date.now()) sessions.delete(key);
  const token = crypto.randomUUID();
  sessions.set(token, { label: account.label, actor: { id: account.id, role: account.role }, expires: Date.now() + lifetime * 1000 });
  return token;
}
