import { AppError } from "../domain/workflow";

const codes = {
  BAD_REQUEST: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404,
  STALE_VERSION: 409, INVALID_TRANSITION: 409, INVALID_INPUT: 422, INTERNAL: 500,
  RATE_LIMITED: 429, INVALID_SUGGESTION: 502, AI_UNAVAILABLE: 503,
} satisfies Record<AppError["code"], number>;
const headers = { "Cache-Control": "private, no-store" };

export async function respond(handler: () => Promise<unknown>, status = 200) {
  try {
    return Response.json({ data: await handler() }, { status, headers });
  } catch (cause) {
    const { code, message, fields } = cause instanceof AppError ? cause : new AppError("INTERNAL");
    return Response.json({ error: { code, message, fields } }, { status: codes[code], headers });
  }
}

export function requireOrigin(headers: Headers, protocol: string) {
  const host = headers.get("host");
  if (!host || headers.get("origin") !== protocol + "//" + host ||
    headers.get("sec-fetch-site") === "cross-site") throw new AppError("FORBIDDEN");
}

export async function body(request: Request) {
  requireOrigin(request.headers, new URL(request.url).protocol);
  const reader = request.body?.getReader();
  if (!reader || request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw new AppError("BAD_REQUEST");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 81920) {
        await reader.cancel();
        throw new AppError("BAD_REQUEST");
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    throw new AppError("BAD_REQUEST");
  }
}
