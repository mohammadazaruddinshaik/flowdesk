import { creation, parse, statusFilter } from "@/domain/validation";
import { context } from "@/server/auth";
import { body, respond } from "@/server/http";

export function GET(request: Request) {
  return respond(async () => {
    const { service } = await context();
    const params = new URL(request.url).searchParams;
    const query = Object.fromEntries(Array.from(params.keys(), key =>
      [key, params.getAll(key).length > 1 ? params.getAll(key) : params.get(key)]));
    return service.listRequests(parse(statusFilter, query).status);
  });
}

export function POST(request: Request) {
  return respond(async () => {
    const input = await body(request);
    const { service } = await context();
    return service.createDraft(parse(creation, input));
  }, 201);
}
