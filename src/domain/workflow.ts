export const statuses = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"] as const;
export const actions = ["submit", "cancel", "approve", "reject"] as const;
export type RequestStatus = typeof statuses[number];
export type RequestAction = typeof actions[number];
export type UserRole = "CREATOR" | "REVIEWER";
export type User = { id: string; role: UserRole };
export type Draft = { title: string; description: string };
export type Request = Draft & {
  id: string;
  createdBy: string;
  status: RequestStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type Transition = { action: RequestAction; expectedVersion: number };

const messages = {
  BAD_REQUEST: "Malformed request.",
  UNAUTHENTICATED: "Sign in to continue.",
  FORBIDDEN: "Operation not permitted.",
  NOT_FOUND: "Request not found.",
  INVALID_TRANSITION: "Action unavailable in this state.",
  STALE_VERSION: "Request changed. Refresh and try again.",
  INVALID_INPUT: "Check the supplied fields.",
  RATE_LIMITED: "Too many drafting attempts. Try again in a minute.",
  INVALID_SUGGESTION: "The suggestion was incomplete. Try again or enter the request manually.",
  AI_UNAVAILABLE: "AI drafting is unavailable. You can still write your request manually.",
  INTERNAL: "Unable to complete the request.",
};

export class AppError extends Error {
  constructor(readonly code: keyof typeof messages, readonly fields?: Record<string, string[]>) {
    super(messages[code]);
  }
}

export function visible(actor: User, row: Request) {
  if (actor.role === "CREATOR") return row.createdBy === actor.id;
  return actor.role === "REVIEWER" && ["SUBMITTED", "APPROVED", "REJECTED"].includes(row.status);
}

export function validateTransition(actor: User, row: Request, action: RequestAction): RequestStatus {
  if (action === "submit" || action === "cancel") {
    if (actor.role !== "CREATOR" || actor.id !== row.createdBy) throw new AppError("FORBIDDEN");
    if (row.status === "DRAFT") return action === "submit" ? "SUBMITTED" : "CANCELLED";
    if (action === "cancel" && row.status === "SUBMITTED") return "CANCELLED";
  } else if (action === "approve" || action === "reject") {
    if (actor.role !== "REVIEWER") throw new AppError("FORBIDDEN");
    if (row.status === "SUBMITTED") return action === "approve" ? "APPROVED" : "REJECTED";
  }
  throw new AppError("INVALID_TRANSITION");
}
