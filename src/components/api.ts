export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function api<T>(path: string, payload?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, payload === undefined ? { cache: "no-store" } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  if (response.status === 401) window.dispatchEvent(new Event("flowdesk:expired"));
  const result = await response.json();
  if (!response.ok) throw new ApiError(response.status, result.error.message);
  return result.data;
}

export function message(error: unknown) {
  return error instanceof ApiError ? error.message : "Connection failed. Refresh to check your request before retrying.";
}
