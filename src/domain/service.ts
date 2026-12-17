import { AppError, visible, validateTransition, statuses } from "./workflow";
import type { Draft, Request, RequestStatus, Transition, User } from "./workflow";

export interface Repository {
  listRequests(actor: User): Promise<Request[]>;
  getRequest(actor: User, id: string): Promise<Request | null>;
  createDraft(actor: User, draft: Draft): Promise<Request>;
  transitionRequest(actor: User, id: string, command: Transition): Promise<Request>;
}

export class RequestService {
  constructor(private actor: User, private repo: Repository) {}

  async listRequests(status?: RequestStatus) {
    const rows = (await this.repo.listRequests(this.actor)).filter(row => visible(this.actor, row));
    const counts = Object.fromEntries(statuses.map(s => [s, 0]));
    for (const row of rows) counts[row.status]++;
    return { items: status ? rows.filter(row => row.status === status) : rows, counts };
  }

  async getRequest(id: string) {
    const row = await this.repo.getRequest(this.actor, id);
    if (!row || !visible(this.actor, row)) throw new AppError("NOT_FOUND");
    return row;
  }

  async createDraft(draft: Draft) {
    if (this.actor.role !== "CREATOR") throw new AppError("FORBIDDEN");
    return this.repo.createDraft(this.actor, draft);
  }

  async transitionRequest(id: string, command: Transition) {
    const row = await this.getRequest(id);
    if (row.version !== command.expectedVersion) throw new AppError("STALE_VERSION");
    validateTransition(this.actor, row, command.action);
    return this.repo.transitionRequest(this.actor, id, command);
  }
}
