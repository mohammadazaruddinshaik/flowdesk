import type { Repository } from "../domain/service";
import { AppError, visible, validateTransition, type Request } from "../domain/workflow";
import { creation, parse, transition } from "../domain/validation";

export function memoryRepository(): Repository {
  const rows = new Map<string, Request>();
  return {
    async listRequests(actor) {
      return Array.from(rows.values()).reverse().filter(row => visible(actor, row)).map(row => ({ ...row }));
    },
    async getRequest(actor, id) {
      const row = rows.get(id);
      return row && visible(actor, row) ? { ...row } : null;
    },
    async createDraft(actor, input) {
      if (actor.role !== "CREATOR") throw new AppError("FORBIDDEN");
      const now = new Date().toISOString();
      const row: Request = {
        ...parse(creation, input), id: crypto.randomUUID(), createdBy: actor.id,
        status: "DRAFT", version: 1, createdAt: now, updatedAt: now,
      };
      rows.set(row.id, row);
      return { ...row };
    },
    async transitionRequest(actor, id, input) {
      // Keep read, version check and write in the same event-loop turn.
      const command = parse(transition, input);
      const row = rows.get(id);
      if (!row || !visible(actor, row)) throw new AppError("NOT_FOUND");
      if (row.version !== command.expectedVersion) throw new AppError("STALE_VERSION");
      const status = validateTransition(actor, row, command.action);
      const updated = { ...row, status, updatedAt: new Date().toISOString(), version: row.version + 1 };
      rows.set(id, updated);
      return { ...updated };
    },
  };
}
